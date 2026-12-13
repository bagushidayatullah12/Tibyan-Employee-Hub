import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Compass,
  Search,
  Users,
  Building2,
  Shield,
  RotateCcw,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import {
  userManagementService,
  ROLE_DISPLAY_NAMES,
  detectRoleFromPosition,
} from '../../services/userManagementService';
import { getStoredEmployees } from '../../modules/employees/initialEmployees';
import { getRolePortalInfo } from '../../modules/auth/scopeResolver';
import type { RoleCode } from '../../types/auth';
import type { UserAccount } from '../../types/userManagement';
import type { Employee } from '../../types/employee';

interface UnifiedTarget {
  id: string;
  sourceType: 'account' | 'employee';
  fullName: string;
  employeeCode: string;
  email: string;
  roleCode: RoleCode;
  roleName: string;
  branchId: string;
  branchName: string;
  positionName: string;
  divisionName: string;
  unitName: string;
  status: 'active' | 'suspended' | 'inactive';
  rawAccount?: UserAccount;
  rawEmployee?: Employee;
}

export function AdminPortalJumperPage() {
  const navigate = useNavigate();
  const {
    profile: currentProfile,
    isImpersonating,
    impersonatedAccount,
    originalAdminSession,
    jumpToEmployeeOrAccount,
    revertToAdmin,
  } = useAuthStore();

  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRole, setSelectedRole] = useState<string>('all');
  const [selectedBranch, setSelectedBranch] = useState<'all' | 'ikhwan' | 'akhwat'>('all');

  // Load all accounts and master employees (ensures all 145 canonical accounts are available in real environments)
  const rawAccounts = useMemo(() => {
    const isTest = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';
    return isTest
      ? userManagementService.getUserAccounts()
      : userManagementService.ensureCompleteCanonicalAccounts();
  }, []);
  const rawEmployees = useMemo(() => getStoredEmployees(), []);

  // Consolidate into unified selectable targets
  const unifiedTargets = useMemo<UnifiedTarget[]>(() => {
    const list: UnifiedTarget[] = [];
    const seenEmails = new Set<string>();
    const seenEmployeeIds = new Set<string>();

    // 1. Prioritize registered accounts
    for (const acc of rawAccounts) {
      const emailLower = (acc.email || '').toLowerCase();
      seenEmails.add(emailLower);
      if (acc.employee_id) seenEmployeeIds.add(acc.employee_id);

      const branch =
        acc.institution_id === '22222222-2222-2222-2222-222222222222' ? 'akhwat' : 'ikhwan';

      list.push({
        id: acc.id,
        sourceType: 'account',
        fullName: acc.full_name,
        employeeCode: acc.employee_code || '-',
        email: acc.email,
        roleCode: acc.role_code,
        roleName: acc.role_name || ROLE_DISPLAY_NAMES[acc.role_code] || acc.role_code,
        branchId: acc.institution_id || '',
        branchName: acc.branch_name || (branch === 'akhwat' ? 'Ponpes At Tibyan Akhwat' : 'Ponpes At Tibyan Ikhwan'),
        positionName: acc.role_name || 'Staff',
        divisionName: '-',
        unitName: '-',
        status: acc.status || 'active',
        rawAccount: acc,
      });
    }

    // 2. Add remaining employees from Master Excel database
    for (const emp of rawEmployees) {
      if (seenEmployeeIds.has(emp.id)) continue;
      const empEmail = (emp.email || '').toLowerCase();
      if (empEmail && seenEmails.has(empEmail)) continue;

      const detectedRole = detectRoleFromPosition(emp.primary_assignment?.position?.name);
      const branch =
        emp.institution_id === '22222222-2222-2222-2222-222222222222' ? 'akhwat' : 'ikhwan';

      list.push({
        id: emp.id,
        sourceType: 'employee',
        fullName: emp.full_name,
        employeeCode: emp.employee_code || '-',
        email: emp.email || `${emp.employee_code?.toLowerCase() || 'pegawai'}@tibyan.sch.id`,
        roleCode: detectedRole,
        roleName: ROLE_DISPLAY_NAMES[detectedRole] || detectedRole,
        branchId: emp.institution_id,
        branchName: branch === 'akhwat' ? 'Ponpes At Tibyan Akhwat' : 'Ponpes At Tibyan Ikhwan',
        positionName: emp.primary_assignment?.position?.name || 'Staff Pegawai',
        divisionName: emp.primary_assignment?.division?.name || '-',
        unitName: emp.primary_assignment?.unit?.name || '-',
        status: emp.active ? 'active' : 'inactive',
        rawEmployee: emp,
      });
    }

    return list;
  }, [rawAccounts, rawEmployees]);

  // Filter targets
  const filteredTargets = useMemo(() => {
    return unifiedTargets.filter((t) => {
      // Role filter
      if (selectedRole !== 'all' && t.roleCode !== selectedRole) {
        return false;
      }

      // Branch filter
      if (selectedBranch !== 'all') {
        const isAkhwat = t.branchId === '22222222-2222-2222-2222-222222222222';
        if (selectedBranch === 'akhwat' && !isAkhwat) return false;
        if (selectedBranch === 'ikhwan' && isAkhwat) return false;
      }

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = t.fullName.toLowerCase().includes(q);
        const matchCode = t.employeeCode.toLowerCase().includes(q);
        const matchEmail = t.email.toLowerCase().includes(q);
        const matchPos = t.positionName.toLowerCase().includes(q);
        const matchDiv = t.divisionName.toLowerCase().includes(q);
        const matchUnit = t.unitName.toLowerCase().includes(q);
        return matchName || matchCode || matchEmail || matchPos || matchDiv || matchUnit;
      }

      return true;
    });
  }, [unifiedTargets, selectedRole, selectedBranch, searchQuery]);

  // Handle jump
  const handleJump = (target: UnifiedTarget) => {
    let success = false;
    if (target.rawAccount) {
      success = jumpToEmployeeOrAccount(target.rawAccount);
    } else if (target.rawEmployee) {
      success = jumpToEmployeeOrAccount(target.rawEmployee);
    }
    if (success) {
      // Direct smoothly to home
      navigate('/', { replace: true });
    }
  };

  const handleRevert = () => {
    revertToAdmin();
    navigate('/', { replace: true });
  };

  const roleCounters = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const t of unifiedTargets) {
      counts[t.roleCode] = (counts[t.roleCode] || 0) + 1;
    }
    return counts;
  }, [unifiedTargets]);

  const ikhwanCount = unifiedTargets.filter((t) => t.branchId !== '22222222-2222-2222-2222-222222222222').length;
  const akhwatCount = unifiedTargets.filter((t) => t.branchId === '22222222-2222-2222-2222-222222222222').length;

  return (
    <div className="space-y-6 w-full pb-12 animate-fadeIn">
      {/* Header Halaman Portal Jumpers */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-5 sm:p-6 rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)]">
        <div className="flex items-start gap-3">
          <Compass className="w-5 h-5 sm:w-6 sm:h-6 text-[var(--nx-ink)] shrink-0 mt-1" />
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="nx-display-title [font-weight:var(--nx-display-weight,700)] text-[var(--nx-ink)]">
                {isAr ? 'مبادل البوابات (Portal Jumpers)' : 'Portal Jumpers'}
              </h1>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--nx-ink)]">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--nx-ink)]" />
                <span>Super Admin Exclusive</span>
              </span>
            </div>
            <p className="nx-page-subtitle mt-1 max-w-2xl">
              {isAr
                ? 'أداة المدير العام للتنقل اللحظي والدخول المباشر إلى أي حساب أو موظف في النظام لمراجعة البوابات والقوائم والصلاحيات.'
                : 'Kemampuan Super Admin untuk melompat dan mengakses sistem PWA sebagai profil akun atau pegawai manapun untuk verifikasi tampilan portal, menu, hak akses, dan data secara real-time.'}
            </p>
          </div>
        </div>

        {isImpersonating && (
          <button
            type="button"
            onClick={handleRevert}
            data-testid="page-revert-admin-btn"
            className="h-9 px-4 rounded-full text-xs sm:text-[13px] font-semibold bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 active:scale-[0.98] flex items-center gap-1.5 cursor-pointer self-start md:self-auto shrink-0 transition-all"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{isAr ? 'العودة للمدير العام' : 'Kembali ke Super Admin'}</span>
          </button>
        )}
      </div>

      {/* Active Impersonation Alert Banner */}
      {isImpersonating && (
        <div className="p-4 rounded-[16px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] flex items-center justify-between gap-3 text-xs text-[var(--nx-ink)]">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0 text-[var(--nx-ink)]" />
            <span className="truncate">
              <strong className="text-[var(--nx-ink)]">{isAr ? 'تنبيه الجلسة:' : 'Sesi Aktif:'}</strong>{' '}
              {isAr
                ? `أنت مسجل حالياً كـ ${impersonatedAccount?.fullName} (${impersonatedAccount?.roleName}). يمكنك اختيار حساب آخر أدناه للقفز إليه مباشرة.`
                : `Anda saat ini sedang mengakses sistem sebagai ${impersonatedAccount?.fullName} (${impersonatedAccount?.roleName}). Pilih akun lain di bawah untuk melompat langsung.`}
            </span>
          </div>
          <button
            type="button"
            onClick={handleRevert}
            className="font-bold underline text-[var(--nx-ink)] hover:opacity-80 shrink-0 cursor-pointer"
          >
            {isAr ? 'إنهاء الجلسة' : 'Revert ke Super Admin'}
          </button>
        </div>
      )}

      {/* Quick Stats Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-ink)]">
          <div className="flex items-center justify-between text-xs text-[var(--nx-ink)] font-semibold">
            <span>Total Akun Sistem</span>
            <Users className="w-4 h-4 text-[var(--nx-ink)]" />
          </div>
          <p className="text-2xl sm:text-3xl font-semibold text-[var(--nx-ink)] nx-tabular mt-2">
            {unifiedTargets.length}
          </p>
          <p className="text-[11px] text-[var(--nx-ink)] mt-0.5">Pegawai & User PWA</p>
        </div>

        <div className="p-4 rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-ink)]">
          <div className="flex items-center justify-between text-xs text-[var(--nx-ink)] font-semibold">
            <span>Cabang Ikhwan</span>
            <Building2 className="w-4 h-4 text-[var(--nx-ink)]" />
          </div>
          <p className="text-2xl sm:text-3xl font-semibold text-[var(--nx-ink)] nx-tabular mt-2">
            {ikhwanCount}
          </p>
          <p className="text-[11px] text-[var(--nx-ink)] mt-0.5">Kampus 1 Ikhwan</p>
        </div>

        <div className="p-4 rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-ink)]">
          <div className="flex items-center justify-between text-xs text-[var(--nx-ink)] font-semibold">
            <span>Cabang Akhwat</span>
            <Building2 className="w-4 h-4 text-[var(--nx-ink)]" />
          </div>
          <p className="text-2xl sm:text-3xl font-semibold text-[var(--nx-ink)] nx-tabular mt-2">
            {akhwatCount}
          </p>
          <p className="text-[11px] text-[var(--nx-ink)] mt-0.5">Kampus 2 Akhwat</p>
        </div>

        <div className="p-4 rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-ink)]">
          <div className="flex items-center justify-between text-xs text-[var(--nx-ink)] font-semibold">
            <span>Varian Portal Role</span>
            <Shield className="w-4 h-4 text-[var(--nx-ink)]" />
          </div>
          <p className="text-2xl sm:text-3xl font-semibold text-[var(--nx-ink)] nx-tabular mt-2">
            10
          </p>
          <p className="text-[11px] text-[var(--nx-ink)] mt-0.5">Portal Khusus Berbeda</p>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="p-4 rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] space-y-3.5">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          {/* Search box */}
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 absolute start-3 top-1/2 -translate-y-1/2 text-[var(--nx-ink)] pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                isAr
                  ? 'ابحث بالاسم، الكود، الوظيفة...'
                  : 'Cari nama pegawai, kode TYB, jabatan, unit, email...'
              }
              className="w-full ps-9 pe-4 py-2.5 neuo-search-input text-xs sm:text-sm text-[var(--nx-ink)] placeholder:text-[var(--nx-ink)] placeholder:opacity-55 transition-all"
              data-testid="portal-jumper-search-input"
            />
          </div>

          {/* Branch filter buttons */}
          <div className="flex items-center gap-1.5 p-1.5 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] shrink-0 self-start sm:self-auto" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={selectedBranch === 'all'}
              onClick={() => setSelectedBranch('all')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                selectedBranch === 'all'
                  ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                  : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
              }`}
            >
              Semua Cabang ({unifiedTargets.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={selectedBranch === 'ikhwan'}
              onClick={() => setSelectedBranch('ikhwan')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                selectedBranch === 'ikhwan'
                  ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                  : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
              }`}
            >
              Ikhwan ({ikhwanCount})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={selectedBranch === 'akhwat'}
              onClick={() => setSelectedBranch('akhwat')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                selectedBranch === 'akhwat'
                  ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                  : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
              }`}
            >
              Akhwat ({akhwatCount})
            </button>
          </div>
        </div>

        {/* Role pills horizontal scroll */}
        <div className="flex items-center gap-1.5 p-1.5 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] overflow-x-auto no-scrollbar w-fit max-w-full" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={selectedRole === 'all'}
            onClick={() => setSelectedRole('all')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              selectedRole === 'all'
                ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
            }`}
          >
            Semua Role ({unifiedTargets.length})
          </button>

          {(
            [
              'super_admin',
              'pembina_yayasan',
              'admin_hr',
              'admin_payroll',
              'pimpinan_pesantren',
              'kepala_divisi',
              'kepala_unit',
              'recruiter',
              'pegawai',
            ] as RoleCode[]
          ).map((code) => {
            const count = roleCounters[code] || 0;
            const portalInfo = getRolePortalInfo(code);
            return (
              <button
                key={code}
                type="button"
                role="tab"
                aria-selected={selectedRole === code}
                onClick={() => setSelectedRole(code)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  selectedRole === code
                    ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                    : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
                }`}
              >
                {portalInfo.portalNameId} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Target Account Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
        {filteredTargets.map((target) => {
          const isCurrentUser = currentProfile?.email?.toLowerCase() === target.email.toLowerCase();
          const isOriginalAdmin =
            originalAdminSession?.profile.email.toLowerCase() === target.email.toLowerCase();
          const portalInfo = getRolePortalInfo(target.roleCode);

          return (
            <div
              key={`${target.sourceType}-${target.id}`}
              data-testid={`portal-target-card-${target.id}`}
              className={`p-4 sm:p-5 rounded-[20px] bg-[var(--nx-surface)] border transition-all flex flex-col justify-between gap-4 text-[var(--nx-ink)] ${
                isCurrentUser
                  ? 'border-[var(--nx-ink)] ring-2 ring-[var(--nx-focus)]/30'
                  : 'border-[var(--nx-hairline)] hover:border-[var(--nx-hairline-strong)]'
              }`}
            >
              {/* Top: Avatar, Name, Code, Badges */}
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-full bg-[var(--nx-surface)] flex items-center justify-center font-semibold text-sm text-[var(--nx-ink)] border border-[var(--nx-hairline-strong)] shrink-0">
                      {target.fullName.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h3 className="text-sm font-semibold text-[var(--nx-ink)] truncate">
                          {target.fullName}
                        </h3>
                        {isOriginalAdmin && !isCurrentUser && (
                          <span className="text-[11px] font-semibold text-[var(--nx-ink)]">
                            • Sesi Asal
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] font-mono text-[var(--nx-ink)]">
                        {target.employeeCode}
                      </p>
                    </div>
                  </div>

                  <span className="text-[10px] font-semibold uppercase tracking-wider shrink-0 text-[var(--nx-ink)]">
                    {target.branchId === '22222222-2222-2222-2222-222222222222' ? 'Akhwat' : 'Ikhwan'}
                  </span>
                </div>

                {/* Role and Position Meta */}
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[11px] font-semibold text-[var(--nx-ink)]">
                      {portalInfo.portalNameId} •
                    </span>
                    <span className="text-[10px] font-medium text-[var(--nx-ink)] truncate">
                      {target.positionName}
                    </span>
                  </div>

                  <p className="text-[11px] text-[var(--nx-ink)] truncate">
                    {target.email}
                  </p>

                  <p className="text-[10px] text-[var(--nx-ink)] line-clamp-2 leading-relaxed">
                    {portalInfo.descriptionId}
                  </p>
                </div>
              </div>

              {/* Bottom: Jump action button */}
              <div className="pt-2 border-t border-[var(--nx-hairline)]">
                {isCurrentUser ? (
                  <div className="w-full py-2 rounded-full text-center text-xs font-semibold text-[var(--nx-ink)] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] flex items-center justify-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-[var(--nx-ink)]" />
                    <span>Akun Aktif Saat Ini</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleJump(target)}
                    data-testid={`jump-btn-${target.id}`}
                    className="w-full py-2.5 px-3 rounded-full text-xs font-semibold bg-[var(--nx-ink)] hover:opacity-90 active:scale-[0.98] text-[var(--nx-on-ink)] transition-all flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nx-focus)]"
                    title={`Lompat ke akun ${target.fullName}`}
                  >
                    <Compass className="w-4 h-4" />
                    <span>Jump ke {portalInfo.portalNameId}</span>
                    <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {filteredTargets.length === 0 && (
        <div className="p-12 text-center rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] space-y-3 text-[var(--nx-ink)]">
          <Compass className="w-10 h-10 mx-auto text-[var(--nx-ink)] opacity-50" />
          <h3 className="text-sm font-semibold text-[var(--nx-ink)]">
            Tidak ada akun atau pegawai yang cocok
          </h3>
          <p className="text-xs text-[var(--nx-ink)]">
            Coba ubah kata kunci pencarian atau reset filter role dan cabang.
          </p>
        </div>
      )}
    </div>
  );
}
