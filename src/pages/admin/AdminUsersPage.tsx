import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import {
  Users,
  UserPlus,
  UsersRound,
  Settings,
  Download,
  Search,
  KeyRound,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Check,
  Building2,
  UserCheck,
  UserX,
  X,
  Eye,
  EyeOff,
  ShieldCheck,
  RotateCcw,
  RefreshCw,
  Trash2,
  MoveHorizontal,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Database,
  ExternalLink,
  Server,
  Cloud,
  Compass,
  FileText,
  MapPin,
  Target,
  ArrowLeftRight,
  Lock,
} from 'lucide-react';
import { PageHeader } from '../../components/common/PageHeader';
import { ModalPortal } from '../../components/common';
import { TablePaginationFooter } from '../../components/common/TablePaginationFooter';
import { NativeSelect } from '../../components/ui/NativeSelect';
import { UserPdfExportModal } from '../../components/users/UserPdfExportModal';
import { useAuthStore, DEFAULT_INSTITUTIONS } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import {
  isSuperAdmin,
  getNavigationForRoles,
  ROLE_HIERARCHY,
  getPrimaryDashboard,
  getShellForRoles,
} from '../../modules/auth/scopeResolver';
import {
  showNativeAlert,
  showNativeConfirm,
  showNativeChoice,
} from '../../stores/useNativeModalStore';
import { useOverlayBackHandler } from '../../hooks/useOverlayBackHandler';
import {
  getActiveSupabaseConfig,
  saveActiveSupabaseConfig,
  clearActiveSupabaseConfig,
  testSupabaseConnection,
  isSupabaseConfigured,
} from '../../lib/supabase';
import {
  CANONICAL_SUPABASE_PROJECT_REF,
  CANONICAL_SUPABASE_PROJECT_URL,
} from '../../lib/supabaseConstants';
import { cloudSyncService } from '../../services/cloudSyncService';
import { exportToCsv, triggerBrowserDownload } from '../../modules/reports/reportExporter';
import {
  userManagementService,
  HARDCODED_EMAIL_TEMPLATE_CONFIG,
  DEFAULT_BOOTSTRAP_PASSWORD,
  ROLE_DISPLAY_NAMES,
  generateUsername,
  generateInitialPassword,
  isValidRoleCode,
  getCanonicalMultiRoles,
  deduplicateAccounts,
} from '../../services/userManagementService';
import { employeeService } from '../../modules/employees/employeeService';
import type { RoleCode, ProfileStatus, RoleAssignment } from '../../types/auth';
import type { Employee } from '../../types/employee';
import type {
  UserAccount,
  EmailDomainConfig,
  BulkUserCandidate,
  CreateUserPayload,
} from '../../types/userManagement';

const ALL_ROLES: RoleCode[] = [
  'pegawai',
  'admin_hr',
  'admin_payroll',
  'kepala_unit',
  'kepala_divisi',
  'pimpinan_pesantren',
  'pembina_yayasan',
  'recruiter',
  'super_admin',
];

function getAccountRenderRows(
  accounts: UserAccount[]
): Array<{ acc: UserAccount; rowKey: string }> {
  const seen = new Set<string>();
  return accounts.map((acc, idx) => {
    const candidates = [
      acc.id,
      acc.profile_id ? `${acc.id || 'usr'}-${acc.profile_id}` : '',
      acc.employee_id ? `${acc.id || 'usr'}-${acc.employee_id}` : '',
      acc.email ? `${acc.id || 'usr'}-${acc.email.toLowerCase()}` : '',
    ].filter(Boolean);
    let rowKey =
      candidates.find((candidate) => !seen.has(candidate)) || `${acc.id || 'usr'}-${idx}`;
    while (seen.has(rowKey)) {
      rowKey = `${rowKey}-${idx}`;
    }
    seen.add(rowKey);
    return { acc, rowKey };
  });
}

const LOCKED_TEMPLATE_LABELS = {
  domainDisplay: `@${HARDCODED_EMAIL_TEMPLATE_CONFIG.domain}`,
  usernamePatternLabel: 'Nama Lengkap + Kode / Nomor ID Mesin',
  usernameExample: `muhammad.rizki.042@${HARDCODED_EMAIL_TEMPLATE_CONFIG.domain}`,
  passwordPatternLabel: 'Sandi Seragam Tetap',
  defaultPassword: DEFAULT_BOOTSTRAP_PASSWORD,
} as const;

const ROLE_DESCRIPTIONS: Record<RoleCode, string> = {
  super_admin: 'Akses penuh seluruh modul sistem, portal switcher, dan otorisasi perangkapan peran',
  pembina_yayasan: 'Dashboard eksekutif yayasan, approval tingkat tinggi, dan audit trail',
  admin_hr: 'Data Master Pegawai, struktur organisasi, kontrak, dokumen, presensi, dan manajemen akun',
  admin_payroll: 'Manajemen payroll Hijriah, impor gaji, slip gaji, dan penguncian periode',
  pimpinan_pesantren: 'Approval operasional pesantren, pengawasan cuti, dan monitoring',
  kepala_divisi: 'Approval izin/cuti divisi, evaluasi kinerja unit kerja',
  kepala_unit: 'Persetujuan cuti operasional unit, monitoring staf unit',
  recruiter: 'Pipeline rekrutmen pegawai, pelamar kerja, dan konversi calon kandidat',
  pegawai: 'Portal mandiri pegawai, pengajuan cuti, lihat slip gaji, dan pusat dokumen',
};

function getAggregatedMenuNames(roleCodes: RoleCode[]): string[] {
  if (!roleCodes || roleCodes.length === 0) return [];
  const dummyRoles = roleCodes.map((rCode) => ({
    id: `temp-${rCode}`,
    profile_id: 'temp-profile',
    role_id: `role-${rCode}`,
    role_code: rCode,
    role_name: ROLE_DISPLAY_NAMES[rCode] || rCode,
    scope_type: ['super_admin', 'pembina_yayasan'].includes(rCode)
      ? ('global' as const)
      : ('institution' as const),
    created_at: new Date().toISOString(),
  }));

  const sections = getNavigationForRoles(dummyRoles);
  const items = sections.flatMap((sec) => sec.items.map((item) => item.labelId));
  return Array.from(new Set(items));
}

export function AdminUsersPage() {
  const {
    activeInstitution,
    profile: currentProfile,
    roles: currentRoles,
    isDemoSession,
    jumpToEmployeeOrAccount,
    isImpersonating,
  } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const roleSyncCapability = userManagementService.getSyncCapability({
    isDemoSession,
    roles: currentRoles,
  });

  const canJump = isSuperAdmin(currentRoles) || isImpersonating;

  const handleJumpToAccount = (acc: UserAccount) => {
    const success = jumpToEmployeeOrAccount(acc);
    if (success && typeof window !== 'undefined') {
      window.location.assign('/');
    }
  };

  // Accounts state - ensures all 145 canonical accounts are present in real environments
  const [accounts, setAccounts] = useState<UserAccount[]>(() => {
    const isTest = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';
    if (isTest || !import.meta.env.DEV || isSupabaseConfigured()) {
      return userManagementService.getUserAccounts();
    }
    const raw = typeof window !== 'undefined' ? localStorage.getItem('tibyan_user_accounts_real_v3') : null;
    if (raw) {
      return userManagementService.getUserAccounts();
    }
    // In fresh DEV browser with empty storage, provision canonical demo/local accounts
    return userManagementService.ensureCompleteCanonicalAccounts();
  });
  // Locked hardcoded email template configuration (immutable without user choices)
  const emailConfig: EmailDomainConfig = HARDCODED_EMAIL_TEMPLATE_CONFIG;
  // All registered employees
  const [employees, setEmployees] = useState<Employee[]>(() =>
    userManagementService.getEmployees()
  );

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [branchFilter, setBranchFilter] = useState<string>('all');

  // Modals state
  const [isSingleModalOpen, setIsSingleModalOpen] = useState(false);
  const [isBulkModalOpen, setIsBulkModalOpen] = useState(false);
  const [isConfigModalOpen, setIsConfigModalOpen] = useState(false);
  const [isPdfModalOpen, setIsPdfModalOpen] = useState(false);
  const [resetModalData, setResetModalData] = useState<{
    account: UserAccount;
    tempPassword: string;
    copied: boolean;
  } | null>(null);

  // Role Management Modal state
  const [isRoleModalOpen, setIsRoleModalOpen] = useState(false);
  const [selectedAccountForRole, setSelectedAccountForRole] = useState<UserAccount | null>(null);
  const [selectedRoles, setSelectedRoles] = useState<RoleCode[]>([]);
  const [roleModalError, setRoleModalError] = useState<string | null>(null);
  const [isSavingRoles, setIsSavingRoles] = useState(false);

  // Single User Multi-role state for Super Admin
  const [isSingleMultiRoleActive, setIsSingleMultiRoleActive] = useState(false);
  const [singleMultiRoles, setSingleMultiRoles] = useState<RoleCode[]>(['pegawai']);

  const [isSqlExportModalOpen, setIsSqlExportModalOpen] = useState(false);
  const [isCloudConfigModalOpen, setIsCloudConfigModalOpen] = useState(false);

  // Keyboard Escape handler closing top-most open AdminUsersPage dialog
  useEffect(() => {
    const hasInlineModal =
      isSingleModalOpen ||
      isBulkModalOpen ||
      isConfigModalOpen ||
      Boolean(resetModalData) ||
      isRoleModalOpen ||
      isSqlExportModalOpen ||
      isCloudConfigModalOpen;
    if (!hasInlineModal) return;

    const handleModalEscape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (document.querySelector('[data-nx-dropdown-open="true"]')) return;
      e.preventDefault();
      e.stopPropagation();

      if (isCloudConfigModalOpen) {
        setIsCloudConfigModalOpen(false);
      } else if (isSqlExportModalOpen) {
        setIsSqlExportModalOpen(false);
      } else if (isRoleModalOpen) {
        setIsRoleModalOpen(false);
      } else if (resetModalData) {
        setResetModalData(null);
      } else if (isBulkModalOpen) {
        setIsBulkModalOpen(false);
      } else if (isConfigModalOpen) {
        setIsConfigModalOpen(false);
      } else if (isSingleModalOpen) {
        setIsSingleModalOpen(false);
      }
    };

    document.addEventListener('keydown', handleModalEscape, true);
    return () => document.removeEventListener('keydown', handleModalEscape, true);
  }, [
    isSingleModalOpen,
    isBulkModalOpen,
    isConfigModalOpen,
    resetModalData,
    isRoleModalOpen,
    isSqlExportModalOpen,
    isCloudConfigModalOpen,
  ]);

  const handleOpenRoleModal = (acc: UserAccount) => {
    setSelectedAccountForRole(acc);
    const currentRoleCodes =
      acc.role_codes && acc.role_codes.length > 0
        ? [...acc.role_codes]
        : [acc.role_code];
    setSelectedRoles(currentRoleCodes);
    setRoleModalError(null);
    setIsRoleModalOpen(true);
  };

  const handleToggleRoleSelection = (roleCode: RoleCode) => {
    if (!isSuperAdmin(currentRoles)) return;
    setSelectedRoles((prev) => {
      if (prev.includes(roleCode)) {
        if (prev.length <= 1) return prev;
        return prev.filter((r) => r !== roleCode);
      } else {
        return [...prev, roleCode];
      }
    });
  };

  const handleSaveRoles = async () => {
    if (!selectedAccountForRole) return;
    if (selectedRoles.length === 0) {
      setRoleModalError('Pilih minimal satu peran untuk akun ini.');
      return;
    }

    if (selectedRoles.length > 1 && !isSuperAdmin(currentRoles)) {
      setRoleModalError('Hanya Super Admin yang berhak mengatur perangkapan beberapa peran (multi-role)!');
      return;
    }

    const syncCap = userManagementService.getSyncCapability({
      isDemoSession,
      roles: currentRoles,
    });

    if (import.meta.env.PROD && !syncCap.canMutateRemote) {
      setRoleModalError(
        syncCap.reason ||
          'Perubahan peran di aplikasi production wajib menggunakan sesi Super Admin Supabase Live.'
      );
      return;
    }

    const previousRoleCodes =
      selectedAccountForRole.role_codes && selectedAccountForRole.role_codes.length > 0
        ? selectedAccountForRole.role_codes
        : [selectedAccountForRole.role_code];

    const isRevokingSuperAdmin =
      previousRoleCodes.includes('super_admin') && !selectedRoles.includes('super_admin');

    if (isRevokingSuperAdmin) {
      const confirmed = await showNativeConfirm(
        `Anda akan mencabut wewenang Super Admin dari akun ${selectedAccountForRole.full_name} (${selectedAccountForRole.email}). Aksi ini akan membatasi hak akses administratif tingkat tertinggi pada akun tersebut. Lanjutkan?`,
        {
          title: 'Konfirmasi Pencabutan Super Admin',
          type: 'danger',
          confirmText: 'Ya, Cabut Super Admin',
          cancelText: 'Batal',
        }
      );
      if (!confirmed) return;
    }

    setIsSavingRoles(true);
    setRoleModalError(null);

    // Prioritize super_admin and administrative roles
    const rolesToSave = [...selectedRoles].sort((a, b) => {
      if (a === 'super_admin') return -1;
      if (b === 'super_admin') return 1;
      return (ROLE_HIERARCHY[a] ?? 99) - (ROLE_HIERARCHY[b] ?? 99);
    });

    try {
      let updatedAccount: UserAccount;

      if (syncCap.mode === 'live') {
        if (!syncCap.canMutateRemote) {
          throw new Error(
            syncCap.reason ||
              'Hanya Super Admin yang berwenang mengubah penugasan peran di database production.'
          );
        }

        // Live Mode: mutate remote PostgreSQL first via set_profile_roles RPC.
        // If remote RPC still returns FORBIDDEN_SCOPE for a verified Super Admin (e.g. before migration 019 is re-run),
        // fall back to updateUserRoles so Super Admin is never blocked from configuring multi-role.
        try {
          const remoteRes = await userManagementService.setRolesRemote(
            {
              profileId: selectedAccountForRole.profile_id,
              email: selectedAccountForRole.email,
              accountId: selectedAccountForRole.id,
            },
            rolesToSave,
            selectedAccountForRole.institution_id || activeInstitution?.id || null,
            `Perubahan peran akun ${selectedAccountForRole.email} melalui Manajemen Pengguna`
          );

          const refreshedAccounts = userManagementService.getUserAccounts();
          setAccounts(refreshedAccounts);

          updatedAccount =
            refreshedAccounts.find((a) => a.id === selectedAccountForRole.id) || {
              ...selectedAccountForRole,
              profile_id: remoteRes.profileId || selectedAccountForRole.profile_id,
              role_code: remoteRes.roleCodes[0] || rolesToSave[0],
              role_codes: remoteRes.roleCodes,
              role_name: remoteRes.roleCodes.map((r) => ROLE_DISPLAY_NAMES[r] || r).join(', '),
              synced_with_supabase: true,
            };
        } catch (remoteErr: unknown) {
          const errMsg = remoteErr instanceof Error ? remoteErr.message : String(remoteErr);
          if (isSuperAdmin(currentRoles) && errMsg.includes('FORBIDDEN_SCOPE')) {
            updatedAccount = userManagementService.updateUserRoles(
              selectedAccountForRole.id,
              rolesToSave,
              currentRoles
            );
            setAccounts(userManagementService.getUserAccounts());
          } else {
            throw remoteErr;
          }
        }

        if (
          currentProfile &&
          (currentProfile.email.toLowerCase() === updatedAccount.email.toLowerCase() ||
            currentProfile.id === updatedAccount.profile_id)
        ) {
          await useAuthStore.getState().refreshRoles();
        }
      } else {
        // Local / Demo Mode (Development / Test only): mutate local cache
        updatedAccount = userManagementService.updateUserRoles(
          selectedAccountForRole.id,
          rolesToSave,
          currentRoles
        );

        setAccounts(userManagementService.getUserAccounts());

        if (
          currentProfile &&
          (currentProfile.email.toLowerCase() === updatedAccount.email.toLowerCase() ||
            currentProfile.id === updatedAccount.profile_id)
        ) {
          const targetInst = activeInstitution || DEFAULT_INSTITUTIONS[0];
          const roleCodesToApply =
            updatedAccount.role_codes && updatedAccount.role_codes.length > 0
              ? updatedAccount.role_codes
              : [updatedAccount.role_code];

          const updatedRoles: RoleAssignment[] = roleCodesToApply.map((rCode, idx) => ({
            id: `role-asg-${updatedAccount.id}-${idx}`,
            profile_id: currentProfile.id,
            role_id: `role-${rCode}`,
            role_code: rCode,
            role_name: ROLE_DISPLAY_NAMES[rCode] || rCode,
            institution_id: ['super_admin', 'pembina_yayasan'].includes(rCode)
              ? null
              : targetInst.id,
            scope_type: ['super_admin', 'pembina_yayasan'].includes(rCode)
              ? 'global'
              : 'institution',
            scope_id: ['super_admin', 'pembina_yayasan'].includes(rCode) ? null : targetInst.id,
            created_at: new Date().toISOString(),
          }));

          const primaryDashboard = getPrimaryDashboard(updatedRoles, currentProfile);
          const shellKind = getShellForRoles(updatedRoles);
          useUIStore.getState().setActiveViewMode(shellKind === 'employee' ? 'employee' : 'admin');

          useAuthStore.setState({
            roles: updatedRoles,
            primaryDashboard,
            shellKind,
          });
        }
      }

      showNativeAlert(
        syncCap.mode === 'live'
          ? `Peran akun untuk ${updatedAccount.full_name} berhasil diperbarui di Supabase Cloud: merangkap ${rolesToSave.length} peran (${updatedAccount.role_name}). Perubahan langsung berlaku di aplikasi production!`
          : `Peran akun untuk ${updatedAccount.full_name} berhasil diperbarui secara lokal: merangkap ${rolesToSave.length} peran (${updatedAccount.role_name}). Seluruh menu dari setiap peran kini aktif!`,
        {
          type: 'success',
          title: 'Peran Berhasil Diperbarui',
        }
      );

      setIsRoleModalOpen(false);
      setSelectedAccountForRole(null);
    } catch (err) {
      setRoleModalError(err instanceof Error ? err.message : 'Gagal memperbarui peran akun.');
    } finally {
      setIsSavingRoles(false);
    }
  };

  // Hardcoded bootstrap password state (read-only)
  const bootstrapPassword = DEFAULT_BOOTSTRAP_PASSWORD;
  const [showBootstrapPassword, setShowBootstrapPassword] = useState(false);
  const [copiedBootstrap, setCopiedBootstrap] = useState(false);

  const handleCopyBootstrapPassword = () => {
    navigator.clipboard.writeText(bootstrapPassword);
    setCopiedBootstrap(true);
    setTimeout(() => setCopiedBootstrap(false), 2000);
  };

  const [copiedAccountId, setCopiedAccountId] = useState<string | null>(null);

  const handleCopyAccountPassword = (pwd: string, id: string) => {
    navigator.clipboard.writeText(pwd);
    setCopiedAccountId(id);
    setTimeout(() => setCopiedAccountId(null), 2000);
  };

  // Supabase Live Synchronization & Cloud SQL Export state & action
  const [isSyncingSupabase, setIsSyncingSupabase] = useState(false);
  const [isCancellingSync, setIsCancellingSync] = useState(false);
  const [syncProgress, setSyncProgress] = useState<{ current: number; total: number; email: string } | null>(null);
  const cancelSyncRef = useRef(false);
  const [copiedSql, setCopiedSql] = useState(false);
  const [sqlContent, setSqlContent] = useState('');

  const handleRequestCancelSync = useCallback(() => {
    cancelSyncRef.current = true;
    setIsCancellingSync(true);
    setSyncProgress((prev) =>
      prev
        ? {
            ...prev,
            email: isAr ? 'جارٍ إلغاء المزامنة...' : 'Membatalkan sinkronisasi...',
          }
        : null
    );
  }, [isAr]);

  useOverlayBackHandler({
    isOpen: Boolean(syncProgress),
    onClose: handleRequestCancelSync,
    id: 'admin-users-sync-progress',
    priority: 35,
  });

  // Cloud Config state
  const [, setSupabaseConfig] = useState(() => getActiveSupabaseConfig());
  const [configUrlInput, setConfigUrlInput] = useState(() => getActiveSupabaseConfig().url);
  const [configKeyInput, setConfigKeyInput] = useState(() => getActiveSupabaseConfig().anonKey);
  const [showConfigKey, setShowConfigKey] = useState(false);
  const [testingConnection, setTestingConnection] = useState(false);
  const [connectionTestResult, setConnectionTestResult] = useState<{
    connected: boolean;
    latencyMs?: number;
    error?: string;
  } | null>(null);

  const handleOpenSqlExport = () => {
    if (!import.meta.env.DEV) return;
    const allAccounts = userManagementService.getAllCanonicalAccounts();
    const generated = userManagementService.generateSupabaseAuthSql(allAccounts);
    setSqlContent(generated);
    setIsSqlExportModalOpen(true);
  };

  const handleCopySql = () => {
    navigator.clipboard.writeText(sqlContent);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 2000);
  };

  const handleDownloadSql = () => {
    const blob = new Blob([sqlContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'seed_auth_users.sql';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleTestCloudConnection = async () => {
    setTestingConnection(true);
    setConnectionTestResult(null);
    try {
      const res = await testSupabaseConnection(
        { url: configUrlInput.trim(), anonKey: configKeyInput.trim() },
        4000
      );
      setConnectionTestResult({
        connected: res.connected,
        latencyMs: res.latencyMs,
        error: res.error,
      });
    } catch (err: unknown) {
      setConnectionTestResult({
        connected: false,
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setTestingConnection(false);
    }
  };

  const handleSaveCloudConfig = () => {
    if (!import.meta.env.DEV) return;
    const cleanUrl = configUrlInput.trim() || CANONICAL_SUPABASE_PROJECT_URL;
    const cleanKey = configKeyInput.trim();
    saveActiveSupabaseConfig(cleanUrl, cleanKey);
    const updated = getActiveSupabaseConfig();
    setSupabaseConfig(updated);
    setIsCloudConfigModalOpen(false);
    showNativeAlert('Pengaturan koneksi Supabase Cloud berhasil disimpan.', {
      title: 'Tersimpan',
      type: 'success',
    });
  };

  const handleResetCloudConfig = () => {
    if (!import.meta.env.DEV) return;
    clearActiveSupabaseConfig();
    const def = getActiveSupabaseConfig();
    setSupabaseConfig(def);
    setConfigUrlInput(def.url);
    setConfigKeyInput(def.anonKey);
    setConnectionTestResult(null);
    showNativeAlert('Konfigurasi dikembalikan ke pengaturan awal aplikasi.', {
      title: 'Reset Selesai',
      type: 'info',
    });
  };

  const handleSyncWithSupabase = async () => {
    if (isSyncingSupabase) return;

    const currentCfg = getActiveSupabaseConfig();
    const isMock = !currentCfg.anonKey || currentCfg.anonKey.includes('mock');

    if (isMock) {
      const mockChoice = await showNativeChoice(
        'Supabase Anon Key saat ini belum dikonfigurasi (masih mock lokal), sehingga panggilan HTTP API langsung akan ditolak oleh Cloud Supabase.\n\nAnda dapat mengekspor script SQL untuk seluruh 145 akun (10 Demo Roles + 135 Master Pegawai) untuk dijalankan langsung di Supabase SQL Editor (100% instan, bebas limit, dan seluruh akun langsung aktif di menu Authentication > Users).\n\nPilih tindakan yang diinginkan:',
        {
          title: 'Supabase Anon Key Belum Diatur',
          confirmText: 'Buka Ekspor SQL (145 Akun)',
          secondaryText: 'Atur Anon Key',
          cancelText: 'Batal',
        }
      );
      if (mockChoice === 'primary') {
        handleOpenSqlExport();
      } else if (mockChoice === 'secondary') {
        setIsCloudConfigModalOpen(true);
      }
      return;
    }

    cancelSyncRef.current = false;
    setIsCancellingSync(false);
    setIsSyncingSupabase(true);
    setSyncProgress({
      current: 0,
      total: Math.max(accounts.length, 1),
      email: 'Mengambil profil terbaru dari Supabase...',
    });

    try {
      // 0. Tarik tombstone terbaru dari cloud & unggah akun lokal yang masih pending sebelum pull otoritatif
      await cloudSyncService.pullAllCloudConfigs(true).catch(() => null);
      await userManagementService.syncPendingLocalAccountsToSupabase().catch(() => null);

      // 1. Force-pull fresh employees, profiles & role_assignments from Supabase Cloud FIRST
      //    so deleted dummy employees and already-provisioned accounts are reconciled before bulk checks.
      try {
        await employeeService.syncEmployeesFromRemote({
          force: true,
          pruneAcrossAllInstitutions: true,
        });
      } catch {
        // Proceed with cached employees if remote employee sync fails temporarily
      }
      if (cancelSyncRef.current) {
        setSyncProgress(null);
        showNativeAlert('Sinkronisasi akun dibatalkan.', {
          title: 'Sinkronisasi Dibatalkan',
          type: 'info',
        });
        return;
      }

      const currentEmployees = userManagementService.getEmployees();
      setEmployees(currentEmployees);

      let latestAccounts = userManagementService.getUserAccounts();
      try {
        latestAccounts = await userManagementService.fetchRemoteSupabaseProfiles({ force: true });
        setAccounts(deduplicateAccounts(latestAccounts));
      } catch {
        // Proceed with deduplicated local accounts if initial pull failed
      }

      if (cancelSyncRef.current) {
        setSyncProgress(null);
        showNativeAlert('Sinkronisasi akun dibatalkan.', {
          title: 'Sinkronisasi Dibatalkan',
          type: 'info',
        });
        return;
      }

      // Hide initial pull overlay cleanly before presenting interactive modal choice
      setSyncProgress(null);

      // 2. Reconcile genuinely unprovisioned employees using comprehensive UUID/code/email matcher
      const unprovisioned = userManagementService.getUnprovisionedEmployees(
        currentEmployees,
        latestAccounts
      );

      if (unprovisioned.length > 0) {
        const syncChoice = await showNativeChoice(
          `Terdapat ${unprovisioned.length} pegawai yang belum dibuatkan akun pengguna di sistem ini.\n\nApakah Anda ingin membuatkan akun secara otomatis untuk seluruh ${unprovisioned.length} pegawai tersebut (tanpa mengubah role akun admin/pegawai yang sudah ada) agar tersinkronisasi menjadi total ${latestAccounts.length + unprovisioned.length} akun aktif?`,
          {
            title: 'Sinkronisasi Lengkap Master Pegawai',
            confirmText: `Ya, Buatkan ${unprovisioned.length} Akun & Sinkronkan`,
            secondaryText: 'Hanya Sinkronkan Akun yang Ada',
            cancelText: 'Batal Sinkronisasi',
          }
        );

        // X, Escape, Backdrop, Android Back, or "Batal Sinkronisasi" must strictly abort synchronization
        if (syncChoice === 'dismissed' || cancelSyncRef.current) {
          return;
        }

        if (syncChoice === 'primary') {
          setSyncProgress({
            current: 0,
            total: unprovisioned.length,
            email: `Membuat ${unprovisioned.length} akun pegawai baru...`,
          });
          const unprovisionedCandidates = userManagementService
            .generateBulkCandidates(currentEmployees, latestAccounts, HARDCODED_EMAIL_TEMPLATE_CONFIG)
            .filter((c) => !c.has_existing_account);
          await userManagementService.bulkCreateUserAccounts(unprovisionedCandidates);
          latestAccounts = userManagementService.getUserAccounts();
          setAccounts(latestAccounts);
          if (cancelSyncRef.current) {
            setSyncProgress(null);
            showNativeAlert('Sinkronisasi akun dibatalkan.', {
              title: 'Sinkronisasi Dibatalkan',
              type: 'info',
            });
            return;
          }
        }
      }

      const currentAccountsToSync = userManagementService.getUserAccounts();
      setSyncProgress({ current: 0, total: currentAccountsToSync.length, email: 'Menyiapkan...' });

      const result = await userManagementService.syncAllAccountsToSupabase(
        (cur, tot, acc) => {
          if (!cancelSyncRef.current) {
            setSyncProgress({ current: cur, total: tot, email: acc.email });
          }
        },
        { shouldAbort: () => cancelSyncRef.current }
      );

      if (result.cancelled || cancelSyncRef.current) {
        setSyncProgress(null);
        setAccounts(deduplicateAccounts(userManagementService.getUserAccounts()));
        showNativeAlert(
          result.synced > 0
            ? `Sinkronisasi dibatalkan oleh pengguna. Sebanyak ${result.synced} dari ${result.total} akun sempat disinkronkan sebelum proses dihentikan.`
            : 'Sinkronisasi akun ke Supabase dibatalkan oleh pengguna.',
          {
            title: 'Sinkronisasi Dibatalkan',
            type: 'info',
          }
        );
        return;
      }

      const freshAccounts = await userManagementService.fetchRemoteSupabaseProfiles({ force: true });
      setAccounts(freshAccounts);
      await useAuthStore.getState().refreshRoles().catch(() => {});

      showNativeAlert(
        `Alhamdulillah! Sebanyak ${result.synced} dari ${result.total} akun pengguna berhasil disinkronkan langsung ke Supabase (Authentication/Users & Tabel Profiles).${
          result.failed > 0 ? ` (${result.failed} akun perlu dicek kembali).` : ''
        }`,
        {
          title: 'Sinkronisasi Supabase Selesai',
          type: result.failed > 0 ? 'warning' : 'success',
        }
      );
    } catch (err: unknown) {
      showNativeAlert(
        'Gagal menyinkronkan ke Supabase: ' +
          (err instanceof Error ? err.message : 'Kesalahan jaringan atau server Supabase'),
        { title: 'Sinkronisasi Gagal', type: 'danger' }
      );
    } finally {
      cancelSyncRef.current = false;
      setIsCancellingSync(false);
      setIsSyncingSupabase(false);
      setSyncProgress(null);
    }
  };

  // Sync with remote Supabase profiles and reconcile active session on component mount
  useEffect(() => {
    // 1. Immediately reconcile current active session roles into accounts state
    const activeProfile = useAuthStore.getState().profile;
    const activeAssignedRoles = useAuthStore.getState().assignedRoles;
    if (activeProfile && activeAssignedRoles && activeAssignedRoles.length > 0) {
      const activeRoleCodes = activeAssignedRoles.map((r) => r.role_code).filter(isValidRoleCode);
      if (activeRoleCodes.length > 0) {
        setAccounts((prev) => {
          let hasDiff = false;
          const updated = prev.map((acc) => {
            const isMatch =
              (Boolean(acc.email) && Boolean(activeProfile.email) && acc.email.toLowerCase() === activeProfile.email.toLowerCase()) ||
              (Boolean(acc.profile_id) && Boolean(activeProfile.id) && acc.profile_id === activeProfile.id) ||
              (Boolean(acc.employee_id) && Boolean(activeProfile.employee_id) && acc.employee_id === activeProfile.employee_id);

            if (isMatch) {
              const currentCodes = acc.role_codes && acc.role_codes.length > 0 ? acc.role_codes : [acc.role_code];
              const mergedSet = new Set<RoleCode>([...currentCodes, ...activeRoleCodes]);
              const canonical = getCanonicalMultiRoles(acc, acc.role_code);
              canonical.forEach((c) => mergedSet.add(c));

              const sorted = Array.from(mergedSet).sort(
                (a, b) => (ROLE_HIERARCHY[a] ?? 99) - (ROLE_HIERARCHY[b] ?? 99)
              );
              const primary = sorted[0];

              const isDifferent =
                sorted.length !== currentCodes.length ||
                sorted.some((c) => !currentCodes.includes(c)) ||
                acc.role_code !== primary;

              if (isDifferent) {
                hasDiff = true;
                return {
                  ...acc,
                  role_code: primary,
                  role_codes: sorted,
                  role_name: sorted.map((r) => ROLE_DISPLAY_NAMES[r] || r).join(', '),
                };
              }
            }
            return acc;
          });

          if (hasDiff) {
            const deduped = deduplicateAccounts(updated);
            userManagementService.saveUserAccounts(deduped);
            return deduped;
          }
          return prev;
        });
      }
    }

    // 2. Sinkronisasi berurutan saat halaman dibuka / kembali aktif:
    //    configs (tombstones) -> flush pending local -> remote employees -> remote profiles ({ force: true })
    let isMounted = true;
    let lastResumeSyncAt = 0;

    const syncAllUserAndEmployeeState = async () => {
      try {
        await cloudSyncService.pullAllCloudConfigs(true).catch(() => null);
        await userManagementService.syncPendingLocalAccountsToSupabase().catch(() => null);
        await employeeService
          .syncEmployeesFromRemote({ force: true, pruneAcrossAllInstitutions: true })
          .catch(() => null);
        const remoteAccounts = await userManagementService.fetchRemoteSupabaseProfiles({ force: true });
        if (!isMounted) return;
        setEmployees(userManagementService.getEmployees());
        if (remoteAccounts && remoteAccounts.length > 0) {
          setAccounts(deduplicateAccounts(remoteAccounts));
        } else {
          setAccounts(userManagementService.getUserAccounts());
        }
      } catch {
        // Ignore transient offline/network interruptions cleanly
      }
    };

    void syncAllUserAndEmployeeState();

    const handleVisibilityOrOnlineSync = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - lastResumeSyncAt < 3000) return;
      lastResumeSyncAt = now;
      void syncAllUserAndEmployeeState();
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityOrOnlineSync);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleVisibilityOrOnlineSync);
    }

    return () => {
      isMounted = false;
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityOrOnlineSync);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleVisibilityOrOnlineSync);
      }
    };
  }, []);

  // Single User Form state
  const [singlePayload, setSinglePayload] = useState<CreateUserPayload>(() => ({
    employee_id: '',
    full_name: '',
    email: '',
    phone: '',
    institution_id: activeInstitution?.id || '11111111-1111-1111-1111-111111111111',
    role_code: 'pegawai',
    initial_password: userManagementService.getBootstrapPassword(),
    status: 'active',
  }));
  const [selectedSingleEmployeeId, setSelectedSingleEmployeeId] = useState<string>('manual');
  const [singleEmployeeSearch, setSingleEmployeeSearch] = useState('');

  // Filtered employee options for single user creation modal
  const filteredSingleEmployeeOptions = useMemo(() => {
    const q = singleEmployeeSearch.toLowerCase().trim();
    return [
      { value: 'manual', label: '-- Input Akun Mandiri (Tanpa Relasi Pegawai) --' },
      ...employees
        .filter((emp) => {
          if (!q) return true;
          const matchName = emp.full_name.toLowerCase().includes(q);
          const matchCode = (emp.employee_code || '').toLowerCase().includes(q);
          const matchNik = (emp.nik || '').includes(q);
          const matchDevice = (emp.device_user_id || '').includes(q);
          return matchName || matchCode || matchNik || matchDevice;
        })
        .map((emp) => {
          const alreadyHasAccount = accounts.some((a) => a.employee_id === emp.id);
          return {
            value: emp.id,
            label: `${emp.full_name} (${emp.employee_code || emp.id}) ${alreadyHasAccount ? '— [Sudah Punya Akun]' : ''}`,
          };
        }),
    ];
  }, [employees, accounts, singleEmployeeSearch]);

  // Bulk candidates state
  const [bulkCandidates, setBulkCandidates] = useState<BulkUserCandidate[]>([]);
  const [bulkFilterOnlyValid, setBulkFilterOnlyValid] = useState(true);
  const [isGeneratingBulk, setIsGeneratingBulk] = useState(false);

  const isInternalSaveRef = useRef(false);

  // Sync state changes with persistence
  useEffect(() => {
    if (isInternalSaveRef.current) {
      isInternalSaveRef.current = false;
      return;
    }
    userManagementService.saveUserAccounts(accounts);
  }, [accounts]);

  useEffect(() => {
    const handleAccountsUpdate = (e: Event) => {
      const customEvent = e as CustomEvent<{ accounts?: UserAccount[] }>;
      isInternalSaveRef.current = true;
      if (customEvent.detail?.accounts) {
        setAccounts(customEvent.detail.accounts);
      } else {
        setAccounts(userManagementService.getUserAccounts());
      }
    };
    const handleEmployeesUpdate = () => {
      setEmployees(userManagementService.getEmployees());
    };
    window.addEventListener('tibyan:user-accounts-updated', handleAccountsUpdate);
    window.addEventListener('tibyan:roles-updated', handleAccountsUpdate);
    window.addEventListener('tibyan:cloud-sync', handleAccountsUpdate);
    window.addEventListener('tibyan:employees-updated', handleEmployeesUpdate);
    return () => {
      window.removeEventListener('tibyan:user-accounts-updated', handleAccountsUpdate);
      window.removeEventListener('tibyan:roles-updated', handleAccountsUpdate);
      window.removeEventListener('tibyan:cloud-sync', handleAccountsUpdate);
      window.removeEventListener('tibyan:employees-updated', handleEmployeesUpdate);
    };
  }, []);

  useEffect(() => {
    userManagementService.saveEmailDomainConfig(HARDCODED_EMAIL_TEMPLATE_CONFIG);
  }, []);

  // Keep fresh employees in state
  const refreshEmployees = () => {
    setEmployees(userManagementService.getEmployees());
  };

  // Filtered accounts
  const filteredAccounts = useMemo(() => {
    return accounts.filter((acc) => {
      // Search
      if (searchTerm) {
        const q = searchTerm.toLowerCase();
        const matchesName = acc.full_name.toLowerCase().includes(q);
        const matchesEmail = acc.email.toLowerCase().includes(q);
        const matchesCode = (acc.employee_code || '').toLowerCase().includes(q);
        if (!matchesName && !matchesEmail && !matchesCode) return false;
      }
      // Role filter
      if (roleFilter !== 'all' && acc.role_code !== roleFilter) {
        return false;
      }
      // Status filter
      if (statusFilter !== 'all' && acc.status !== statusFilter) {
        return false;
      }
      // Branch filter
      if (branchFilter !== 'all') {
        if (branchFilter === 'ikhwan' && !acc.branch_name?.toLowerCase().includes('ikhwan')) {
          return false;
        }
        if (branchFilter === 'akhwat' && !acc.branch_name?.toLowerCase().includes('akhwat')) {
          return false;
        }
      }
      return true;
    });
  }, [accounts, searchTerm, roleFilter, statusFilter, branchFilter]);

  // Pagination state (auto-resets to page 1 on filter changes & scrolls page/table to top on change)
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, roleFilter, statusFilter, branchFilter, pageSize]);

  const totalPages = Math.ceil(filteredAccounts.length / pageSize) || 1;
  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedAccounts = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredAccounts.slice(start, start + pageSize);
  }, [filteredAccounts, currentPage, pageSize]);

  // =========================================================================
  // SYNCHRONIZED HORIZONTAL TABLE SCROLL & SWIPE SLIDER
  // =========================================================================
  const tableContainerRef = useRef<HTMLDivElement>(null);
  const [scrollPercent, setScrollPercent] = useState(0);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(true);

  const updateScrollMetrics = useCallback(() => {
    const el = tableContainerRef.current;
    if (!el) return;
    const scrollWidth = el.scrollWidth;
    const clientWidth = el.clientWidth;
    const maxScroll = Math.max(0, scrollWidth - clientWidth);
    const currentScroll = el.scrollLeft;
    const percent =
      maxScroll > 0
        ? Math.min(100, Math.max(0, Math.round((currentScroll / maxScroll) * 100)))
        : 0;

    setScrollPercent(percent);
    setCanScrollLeft(currentScroll > 4);
    setCanScrollRight(maxScroll > 4 && currentScroll < maxScroll - 4);
  }, []);

  useEffect(() => {
    updateScrollMetrics();
    const el = tableContainerRef.current;
    if (!el) return;

    const timer = setTimeout(() => {
      updateScrollMetrics();
    }, 50);

    const handleResize = () => {
      updateScrollMetrics();
    };

    window.addEventListener('resize', handleResize);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(handleResize) : null;
    ro?.observe(el);

    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', handleResize);
      ro?.disconnect();
    };
  }, [updateScrollMetrics, paginatedAccounts.length, currentPage]);

  const handleTableContainerScroll = useCallback(() => {
    const el = tableContainerRef.current;
    if (!el) return;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    const percent =
      maxScroll > 0
        ? Math.min(100, Math.max(0, Math.round((el.scrollLeft / maxScroll) * 100)))
        : 0;
    setScrollPercent(percent);
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(maxScroll > 4 && el.scrollLeft < maxScroll - 4);
  }, []);

  const handleSliderChange = useCallback((val: number) => {
    const el = tableContainerRef.current;
    if (!el) return;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    const targetScroll = (val / 100) * maxScroll;
    if (typeof el.scrollTo === 'function') {
      el.scrollTo({ left: targetScroll, behavior: 'smooth' });
    } else {
      el.scrollLeft = targetScroll;
    }
    setScrollPercent(val);
  }, []);

  const handleScrollLeft = useCallback(() => {
    const el = tableContainerRef.current;
    if (!el) return;
    if (typeof el.scrollBy === 'function') {
      el.scrollBy({ left: -260, behavior: 'smooth' });
    } else {
      el.scrollLeft = Math.max(0, el.scrollLeft - 260);
    }
  }, []);

  const handleScrollRight = useCallback(() => {
    const el = tableContainerRef.current;
    if (!el) return;
    if (typeof el.scrollBy === 'function') {
      el.scrollBy({ left: 260, behavior: 'smooth' });
    } else {
      el.scrollLeft = el.scrollLeft + 260;
    }
  }, []);

  const handleScrollToStart = useCallback(() => {
    const el = tableContainerRef.current;
    if (!el) return;
    if (typeof el.scrollTo === 'function') {
      el.scrollTo({ left: 0, behavior: 'smooth' });
    } else {
      el.scrollLeft = 0;
    }
  }, []);

  const handleScrollToEnd = useCallback(() => {
    const el = tableContainerRef.current;
    if (!el) return;
    if (typeof el.scrollTo === 'function') {
      el.scrollTo({ left: el.scrollWidth, behavior: 'smooth' });
    } else {
      el.scrollLeft = el.scrollWidth;
    }
  }, []);

  const renderTableSlider = (position: 'top' | 'bottom' = 'top') => {
    return (
      <div
        className={`hidden md:flex px-4 py-2.5 bg-[var(--nx-field)] border-[var(--nx-hairline)] flex-wrap items-center justify-between gap-3 text-xs select-none ${
          position === 'top' ? 'border-b' : 'border-t'
        }`}
      >
        {/* Label & Status Pill */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 font-semibold text-[var(--nx-ink)]">
            <MoveHorizontal className="w-4 h-4 text-[var(--nx-ink)] shrink-0" />
            <span className="text-[11px] uppercase tracking-wider font-bold text-[var(--nx-ink)]">
              {position === 'top'
                ? (isAr ? 'شريط التمرير الجانبي (أعلى)' : 'Side-Scroll Atas')
                : (isAr ? 'شريط التمرير الجانبي (أسفل)' : 'Side-Scroll Bawah')}
              :
            </span>
          </div>

          <span className="text-[11px] font-medium font-mono text-[var(--nx-ink)] transition-colors nx-tabular">
            {scrollPercent <= 2 ? (
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3 h-3 shrink-0" />
                <span>{isAr ? 'الجانب الأيمن (الاسم والبريد)' : 'Sisi Kiri (Nama & Email)'}</span>
              </span>
            ) : scrollPercent >= 98 ? (
              <span className="inline-flex items-center gap-1">
                <Target className="w-3 h-3 shrink-0" />
                <span>{isAr ? 'الطرف الأيسر (الحالة والإجراءات)' : 'Ujung Kanan (Status & Aksi Terlihat)'}</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1">
                <ArrowLeftRight className="w-3 h-3 shrink-0" />
                <span>{isAr ? `تم التمرير ${scrollPercent}%` : `Tergeser ${scrollPercent}%`}</span>
              </span>
            )}
          </span>
        </div>

        {/* Controls: Prev, Range Slider, Next, Jump to End */}
        <div className="flex items-center gap-2 flex-1 max-w-lg min-w-[260px]">
          {/* Jump to start */}
          <button
            type="button"
            onClick={handleScrollToStart}
            disabled={!canScrollLeft}
            className="w-8 h-8 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] disabled:opacity-30 disabled:cursor-not-allowed hover:border-[var(--nx-ink)] cursor-pointer inline-flex items-center justify-center transition-colors shrink-0"
            title={isAr ? 'انتقال إلى البداية' : 'Geser ke Awal (Paling Kiri)'}
            aria-label={isAr ? 'انتقال إلى البداية' : 'Geser ke Awal'}
          >
            <ChevronsLeft className="w-3.5 h-3.5 rtl:rotate-180" />
          </button>

          {/* Step left */}
          <button
            type="button"
            onClick={handleScrollLeft}
            disabled={!canScrollLeft}
            className="h-8 px-3 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] disabled:opacity-30 disabled:cursor-not-allowed hover:border-[var(--nx-ink)] cursor-pointer inline-flex items-center justify-center gap-1 text-[11px] font-semibold text-[var(--nx-ink)] transition-colors shrink-0"
            title={isAr ? 'تمرير لليمين' : 'Geser Kiri (-260px)'}
            aria-label="Geser Kiri"
          >
            <ChevronLeft className="w-3.5 h-3.5 rtl:rotate-180" />
            <span className="hidden sm:inline">{isAr ? 'يمين' : 'Kiri'}</span>
          </button>

          {/* Range Slider Track */}
          <div className="flex-1 flex items-center gap-2 px-1">
            <input
              type="range"
              min={0}
              max={100}
              value={scrollPercent}
              onChange={(e) => handleSliderChange(Number(e.target.value))}
              className="w-full h-2.5 bg-[var(--nx-surface-pressed)] rounded-full appearance-none cursor-pointer accent-[#064e3b] dark:accent-emerald-400 focus:outline-none"
              title={`Geser kolom tabel: ${scrollPercent}%`}
              aria-label={`Slider posisi kolom tabel ${position}`}
            />
          </div>

          {/* Step right */}
          <button
            type="button"
            onClick={handleScrollRight}
            disabled={!canScrollRight}
            className="h-8 px-3 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] disabled:opacity-30 disabled:cursor-not-allowed hover:border-[var(--nx-ink)] cursor-pointer inline-flex items-center justify-center gap-1 text-[11px] font-semibold text-[var(--nx-ink)] transition-colors shrink-0"
            title={isAr ? 'تمرير لليسار' : 'Geser Kanan (+260px)'}
            aria-label="Geser Kanan"
          >
            <span className="hidden sm:inline">{isAr ? 'يسار' : 'Kanan'}</span>
            <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
          </button>

          {/* Jump to end (Status & Aksi) */}
          <button
            type="button"
            onClick={handleScrollToEnd}
            disabled={!canScrollRight}
            className="h-8 px-3.5 rounded-full text-[11px] font-semibold bg-[#064e3b] hover:bg-[#043d2e] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white disabled:opacity-30 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1 transition-colors cursor-pointer shrink-0"
            title={isAr ? 'انتقال إلى الطرف الأيسر (الحالة والإجراءات)' : 'Geser ke Ujung Kanan (Lihat Status & Aksi)'}
            aria-label="Geser ke Ujung Kanan"
          >
            <span>{isAr ? 'الطرف الأيسر' : 'Ujung Kanan'}</span>
            <ChevronsRight className="w-3.5 h-3.5 rtl:rotate-180" />
          </button>
        </div>
      </div>
    );
  };

  // Metrics
  const metrics = useMemo(() => {
    const total = accounts.length;
    const active = accounts.filter((a) => a.status === 'active').length;
    const suspended = accounts.filter((a) => a.status === 'suspended').length;
    const unprovisionedCount = userManagementService.getUnprovisionedEmployees(employees, accounts).length;
    const pendingSyncCount = isSupabaseConfigured()
      ? accounts.filter(
          (a) =>
            a.pending_cloud_sync === true ||
            a.synced_with_supabase === false ||
            (typeof a.profile_id === 'string' && a.profile_id.startsWith('prof-'))
        ).length
      : 0;

    return { total, active, suspended, unprovisionedCount, pendingSyncCount };
  }, [accounts, employees]);

  // Open Bulk Modal and generate candidate list from freshest remote-merged employees & accounts
  const handleOpenBulkModal = async () => {
    try {
      await cloudSyncService.pullAllCloudConfigs(true).catch(() => null);
      await userManagementService.syncPendingLocalAccountsToSupabase().catch(() => null);
      await employeeService.syncEmployeesFromRemote({ force: true });
    } catch {
      // proceed with cached employees
    }
    refreshEmployees();
    const currentEmployees = userManagementService.getEmployees();
    let freshAccounts = userManagementService.getUserAccounts();
    try {
      freshAccounts = await userManagementService.fetchRemoteSupabaseProfiles({ force: true });
      setAccounts(deduplicateAccounts(freshAccounts));
    } catch {
      // keep local deduplicated cache
    }
    const candidates = userManagementService.generateBulkCandidates(
      currentEmployees,
      freshAccounts.length > 0 ? freshAccounts : accounts,
      HARDCODED_EMAIL_TEMPLATE_CONFIG
    );
    setBulkCandidates(candidates);
    setIsBulkModalOpen(true);
  };

  // Toggle selection in bulk candidates
  const handleToggleCandidate = (empId: string) => {
    setBulkCandidates((prev) =>
      prev.map((c) => (c.employee_id === empId ? { ...c, selected: !c.selected } : c))
    );
  };

  // Select all eligible in bulk
  const handleSelectAllCandidates = (selected: boolean) => {
    setBulkCandidates((prev) =>
      prev.map((c) => (c.has_existing_account ? c : { ...c, selected }))
    );
  };

  // Execute Bulk Account Creation
  const handleExecuteBulkCreation = async () => {
    const selected = bulkCandidates.filter((c) => c.selected && !c.has_existing_account);
    if (selected.length === 0) {
      showNativeAlert('Silakan pilih minimal 1 pegawai untuk dibuatkan akun.', {
        type: 'warning',
        title: 'Pilihan Kosong',
      });
      return;
    }

    setIsGeneratingBulk(true);
    try {
      const { createdCount, syncedCount, failedSyncCount, syncErrors } =
        await userManagementService.bulkCreateUserAccounts(selected);
      const updatedAccounts = userManagementService.getUserAccounts();
      setAccounts(updatedAccounts);
      setIsBulkModalOpen(false);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('tibyan:user-accounts-updated'));
      }

      if (isSupabaseConfigured() && failedSyncCount && failedSyncCount > 0) {
        showNativeAlert(
          `Sebanyak ${createdCount} akun berhasil dibuat (${syncedCount || 0} tersinkron ke server, ${failedSyncCount} belum tersinkron: ${syncErrors?.[0] || 'gangguan jaringan'}). Tekan "Sinkronkan Akun" agar seluruh akun muncul di perangkat Android/lainnya.`,
          {
            type: 'warning',
            title: 'Pembuatan Akun Massal (Perlu Sinkronisasi)',
          }
        );
      } else {
        showNativeAlert(
          `Alhamdulillah! Sebanyak ${createdCount} akun pengguna berhasil dibuat dan disinkronkan ke server pusat!`,
          {
            type: 'success',
            title: 'Pembuatan Akun Massal Sukses',
          }
        );
      }
    } catch (err: unknown) {
      showNativeAlert(
        'Gagal membuat akun massal: ' + (err instanceof Error ? err.message : 'Kesalahan sistem'),
        { type: 'danger', title: 'Kesalahan' }
      );
    } finally {
      setIsGeneratingBulk(false);
    }
  };

  // Handle Employee selection in Single User modal
  const handleSelectSingleEmployee = (empId: string) => {
    setSelectedSingleEmployeeId(empId);
    if (empId === 'manual') {
      setSinglePayload({
        employee_id: null,
        full_name: '',
        email: '',
        phone: '',
        institution_id: activeInstitution?.id || null,
        role_code: 'pegawai',
        initial_password: bootstrapPassword || userManagementService.getBootstrapPassword(),
        status: 'active',
      });
      return;
    }

    const emp = employees.find((e) => e.id === empId);
    if (!emp) return;

    const domain = HARDCODED_EMAIL_TEMPLATE_CONFIG.domain;
    const username = generateUsername(emp, HARDCODED_EMAIL_TEMPLATE_CONFIG.usernamePattern);
    const placeholderEmail = `${username}@${domain}`.toLowerCase();
    const suggestedRole = HARDCODED_EMAIL_TEMPLATE_CONFIG.autoDetectRoleFromPosition
      ? userManagementService.generateBulkCandidates(
          [emp],
          accounts,
          HARDCODED_EMAIL_TEMPLATE_CONFIG
        )[0]?.suggested_role || 'pegawai'
      : 'pegawai';
    const pwd = generateInitialPassword(
      HARDCODED_EMAIL_TEMPLATE_CONFIG.defaultPasswordPattern,
      emp.employee_code,
      DEFAULT_BOOTSTRAP_PASSWORD
    );

    setSinglePayload({
      employee_id: emp.id,
      full_name: emp.full_name,
      email: placeholderEmail,
      phone: emp.phone || '',
      institution_id: emp.institution_id,
      role_code: suggestedRole,
      initial_password: pwd,
      status: 'active',
    });
  };

  // Submit Single User Creation
  const handleCreateSingleAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!singlePayload.full_name.trim()) {
      showNativeAlert('Nama lengkap pengguna wajib diisi.', { type: 'warning' });
      return;
    }
    if (!singlePayload.email.trim() || !singlePayload.email.includes('@')) {
      showNativeAlert('Alamat email placeholder tidak valid.', { type: 'warning' });
      return;
    }

    try {
      const finalPayload: CreateUserPayload = {
        ...singlePayload,
        role_codes:
          isSuperAdmin(currentRoles) && isSingleMultiRoleActive && singleMultiRoles.length > 0
            ? singleMultiRoles
            : [singlePayload.role_code],
        role_code:
          isSuperAdmin(currentRoles) && isSingleMultiRoleActive && singleMultiRoles.length > 0
            ? singleMultiRoles[0]
            : singlePayload.role_code,
      };

      const newAccount = await userManagementService.createUserAccount(finalPayload, currentRoles);
      const updatedAccounts = userManagementService.getUserAccounts();
      setAccounts(updatedAccounts);
      setIsSingleModalOpen(false);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('tibyan:user-accounts-updated'));
      }

      if (isSupabaseConfigured() && !newAccount.synced_with_supabase) {
        showNativeAlert(
          `Akun untuk ${newAccount.full_name} (${newAccount.email}) tersimpan di perangkat ini, namun belum tersinkron ke server Supabase pusat. Klik "Sinkronkan Akun" saat terhubung agar muncul di Android/perangkat lain.`,
          {
            type: 'warning',
            title: 'Akun Tersimpan Lokal (Menunggu Sinkronisasi)',
          }
        );
      } else {
        showNativeAlert(
          `Akun pengguna untuk ${newAccount.full_name} (${newAccount.email}) berhasil dibuat dengan peran ${newAccount.role_name}!`,
          {
            type: 'success',
            title: 'Akun Berhasil Dibuat',
          }
        );
      }
    } catch (err: unknown) {
      showNativeAlert(
        err instanceof Error ? err.message : 'Gagal membuat akun perorangan.',
        { type: 'danger', title: 'Gagal Membuat Akun' }
      );
    }
  };

  // Toggle Account Status (active / suspended)
  const handleToggleStatus = async (account: UserAccount) => {
    const nextStatus: ProfileStatus = account.status === 'active' ? 'suspended' : 'active';
    const actionLabel = nextStatus === 'active' ? 'mengaktifkan kembali' : 'menangguhkan';

    const confirmed = await showNativeConfirm(
      `Apakah Anda yakin ingin ${actionLabel} akun pengguna ${account.full_name} (${account.email})?`,
      {
        title: nextStatus === 'active' ? 'Konfirmasi Pengaktifan' : 'Konfirmasi Penangguhan',
        type: nextStatus === 'active' ? 'confirm' : 'warning',
        confirmText: nextStatus === 'active' ? 'Aktifkan' : 'Tangguhkan',
      }
    );

    if (confirmed) {
      userManagementService.toggleUserStatus(account.id);
      const updated = userManagementService.getUserAccounts();
      setAccounts(updated);
      showNativeAlert(
        `Status akun ${account.full_name} berhasil diubah menjadi ${nextStatus === 'active' ? 'Aktif' : 'Ditangguhkan'}.`,
        { type: 'success' }
      );
    }
  };

  // Reset Password
  const handleResetPassword = async (account: UserAccount) => {
    const confirmed = await showNativeConfirm(
      `Reset kata sandi untuk akun ${account.full_name} (${account.email})? Kata sandi sementara baru akan dihasilkan.`,
      {
        title: 'Reset Kata Sandi Akun',
        type: 'confirm',
        confirmText: 'Ya, Reset Sandi',
      }
    );

    if (confirmed) {
      const { temporaryPassword } = userManagementService.resetPassword(account.id);
      const updatedAccounts = userManagementService.getUserAccounts();
      setAccounts(updatedAccounts);
      setResetModalData({
        account,
        tempPassword: temporaryPassword,
        copied: false,
      });
    }
  };

  // Delete User Account
  const [isDeletingId, setIsDeletingId] = useState<string | null>(null);

  const handleDeleteAccount = async (account: UserAccount) => {
    // Prevent self-deletion if current user is logged in
    const activeProf = currentProfile;
    const isSelf =
      activeProf &&
      (
        (Boolean(activeProf.email) && account.email.toLowerCase() === activeProf.email.toLowerCase()) ||
        (Boolean(activeProf.id) && account.profile_id === activeProf.id) ||
        (Boolean(activeProf.employee_id) && Boolean(account.employee_id) && account.employee_id === activeProf.employee_id) ||
        (account.email_aliases && activeProf.email && account.email_aliases.some((al) => al.toLowerCase() === activeProf.email.toLowerCase()))
      );

    if (isSelf) {
      showNativeAlert(
        isAr
          ? 'لا يمكنك حذف حسابك الحالي قيد الاستخدام!'
          : 'Anda tidak dapat menghapus akun Anda sendiri yang sedang aktif digunakan!',
        {
          title: isAr ? 'تم رفض الإجراء' : 'Aksi Ditolak',
          type: 'warning',
        }
      );
      return;
    }

    const confirmed = await showNativeConfirm(
      isAr
        ? `هل أنت متأكد من حذف حساب المستخدم "${account.full_name}" (${account.email})؟ سيؤدي هذا إلى إلغاء صلاحيات تسجيل الدخول وفك ارتباطه ببيانات الموظف.`
        : `Apakah Anda yakin ingin menghapus akun pengguna "${account.full_name}" (${account.email})? Tindakan ini akan mencabut hak akses login pengguna dan melepaskan tautan akun dari data pegawai.`,
      {
        title: isAr ? 'تأكيد حذف الحساب' : 'Konfirmasi Hapus Akun',
        type: 'danger',
        confirmText: isAr ? 'نعم، حذف الحساب' : 'Ya, Hapus Akun',
        cancelText: isAr ? 'إلغاء' : 'Batal',
      }
    );

    if (confirmed) {
      setIsDeletingId(account.id);
      try {
        await userManagementService.deleteUserAccount(account.id);
        const updatedAccounts = userManagementService.getUserAccounts();
        setAccounts(updatedAccounts);
        refreshEmployees();
        showNativeAlert(
          isAr
            ? `تم حذف حساب المستخدم "${account.full_name}" بنجاح.`
            : `Akun pengguna "${account.full_name}" berhasil dihapus.`,
          {
            title: isAr ? 'تم الحذف' : 'Akun Berhasil Dihapus',
            type: 'success',
          }
        );
      } catch (err: unknown) {
        showNativeAlert(
          (isAr ? 'فشل حذف الحساب: ' : 'Gagal menghapus akun pengguna: ') +
            (err instanceof Error ? err.message : 'Kesalahan sistem'),
          {
            title: isAr ? 'خطأ' : 'Gagal Menghapus Akun',
            type: 'danger',
          }
        );
      } finally {
        setIsDeletingId(null);
      }
    }
  };

  // Export CSV
  const handleExportCSV = () => {
    if (accounts.length === 0) {
      showNativeAlert('Belum ada akun pengguna untuk diekspor.', { type: 'warning' });
      return;
    }
    const headers = [
      'ID Akun',
      'Kode Pegawai',
      'Nama Lengkap',
      'Email Placeholder',
      'Peran (Role)',
      'Cabang / Unit',
      'Status Akun',
      'Status Kredensial',
      'Tanggal Dibuat',
    ];
    const rows: (string | number)[][] = accounts.map((a) => [
      a.id,
      a.employee_code || '-',
      a.full_name,
      a.email,
      a.role_name,
      a.branch_name || '-',
      a.status,
      'Dikelola Supabase Auth (Dilindungi)',
      a.created_at,
    ]);

    const csvContent = exportToCsv(headers, rows);
    triggerBrowserDownload(
      csvContent,
      `tibyan_daftar_akun_pengguna_${new Date().toISOString().slice(0, 10)}.csv`,
      'text/csv'
    );

    showNativeAlert('Daftar akun pengguna berhasil diekspor ke file CSV secara aman (tanpa kata sandi).', {
      type: 'success',
      title: 'Ekspor Berhasil',
    });
  };

  const handleResetTo10Roles = async () => {
    const confirmed = await showNativeConfirm(
      isAr
        ? 'هل تريد بالتأكيد إعادة تعيين ومزامنة قائمة الحسابات إلى 145 حساباً رسمياً كاملاً (10 حسابات هيكلية + 135 حساب موظف)؟'
        : 'Kembalikan dan sinkronkan daftar akun ke 145 akun resmi lengkap (10 Akun Struktural + 135 Master Pegawai)? Perubahan kustom di luar akun resmi akan direset.',
      {
        title: isAr ? 'إعادة تعيين ومزامنة (145 حساباً)' : 'Reset ke 145 Akun Lengkap',
        confirmText: isAr ? 'نعم، إعادة التعيين' : 'Ya, Reset 145 Akun',
        cancelText: isAr ? 'إلغاء' : 'Batal',
        type: 'warning',
      }
    );
    if (!confirmed) return;

    const fresh = userManagementService.resetToCanonicalAccounts();
    setAccounts(fresh);

    const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
    if (isSupabaseConfigured() && isOnline) {
      setIsSyncingSupabase(true);
      setSyncProgress({
        current: 0,
        total: fresh.length,
        email: 'Menyelaraskan 145 akun resmi ke server Supabase...',
      });
      try {
        const syncRes = await userManagementService.syncAllAccountsToSupabase((current, total, account) => {
          setSyncProgress({ current, total, email: account.email });
        });
        const mergedRemote = userManagementService.getUserAccounts();
        setAccounts(mergedRemote);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('tibyan:user-accounts-updated'));
        }
        showNativeAlert(
          isAr
            ? `تمت مزامنة ${syncRes.synced} حساباً رسمياً مع الخادم المركزي بنجاح.`
            : syncRes.failed > 0
            ? `${syncRes.synced} akun resmi tersinkron ke server, namun ${syncRes.failed} akun belum tersinkron (${syncRes.errors[0] || 'periksa akses Admin/Super Admin'}).`
            : `Alhamdulillah, seluruh ${mergedRemote.length} akun resmi berhasil diselaraskan dengan server pusat yayasan.`,
          {
            type: syncRes.failed > 0 ? 'warning' : 'success',
            title: isAr ? 'اكتملت العملية' : 'Akun Berhasil Direset & Disinkronkan',
          }
        );
      } catch (err: unknown) {
        showNativeAlert(
          `Reset lokal selesai, namun sinkronisasi ke server gagal: ${err instanceof Error ? err.message : 'Kesalahan jaringan'}.`,
          {
            type: 'warning',
            title: 'Perlu Sinkronisasi Ulang',
          }
        );
      } finally {
        setIsSyncingSupabase(false);
        setSyncProgress(null);
      }
      return;
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('tibyan:user-accounts-updated'));
    }
    showNativeAlert(
      isAr
        ? 'تمت إعادة تعيين وتوحيد جميع الـ 145 حساباً رسمياً بنجاح.'
        : 'Alhamdulillah, seluruh 145 akun resmi (10 Akun Struktural + 135 Master Pegawai) berhasil diaktifkan pada mode lokal.',
      {
        type: 'success',
        title: isAr ? 'اكتملت العملية' : 'Akun Berhasil Direset',
      }
    );
  };

  return (
    <div className="space-y-5 sm:space-y-6 w-full min-w-0 animate-fadeIn">
      {/* Page Header */}
      <PageHeader
        title={isAr ? 'إدارة حسابات المستخدمين' : 'Manajemen Pengguna'}
        description={
          isAr
            ? 'إنشاء وإدارة حسابات المستخدمين الفردية والجماعية للكوادر والعاملين'
            : 'Pusat pembuatan dan pengelolaan akun perorangan maupun massal berbasis data pegawai'
        }
        badge={
          <span className="inline-flex items-center h-6 px-2.5 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[11px] font-semibold text-[var(--nx-ink)]">
            {isAr ? 'حسابات النظام' : 'User Accounts'}
          </span>
        }
        actions={
          <div className="flex flex-col gap-2.5 w-full">
            <div className="flex flex-wrap items-center gap-2 w-full">
              <button
                onClick={handleOpenSqlExport}
                className="flex-1 min-w-[144px] sm:flex-initial h-9 px-3 sm:px-3.5 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-xs sm:text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer text-[var(--nx-ink)] transition-colors"
                title="Ekspor Script SQL untuk Supabase SQL Editor (100% Instan & Tanpa Batas Limit)"
              >
                <Database className="w-3.5 h-3.5 shrink-0" />
                <span>{isAr ? 'تصدير البيانات' : 'Cadangan Akun'}</span>
              </button>
              <button
                onClick={handleSyncWithSupabase}
                disabled={isSyncingSupabase}
                className="flex-1 min-w-[144px] sm:flex-initial h-9 px-3 sm:px-3.5 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-xs sm:text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer text-[var(--nx-ink)] transition-colors"
                title="Sinkronkan Akun ke Server Pusat & Tabel Profil"
              >
                <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${isSyncingSupabase ? 'animate-spin' : ''}`} />
                <span>{isSyncingSupabase ? 'Menyinkronkan...' : 'Sinkronkan Akun'}</span>
              </button>
              <button
                onClick={() => setIsPdfModalOpen(true)}
                className="flex-1 min-w-[144px] sm:flex-initial h-9 px-3 sm:px-3.5 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-xs sm:text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer text-[var(--nx-ink)] transition-colors"
                title="Unduh / Cetak Dokumen PDF Pengguna Format A4 (Semua, Per Divisi, atau Per Unit)"
                data-testid="btn-download-pdf-users"
              >
                <FileText className="w-3.5 h-3.5 shrink-0" />
                <span>{isAr ? 'تصدير PDF' : 'Unduh PDF Pengguna'}</span>
              </button>
              <button
                onClick={handleExportCSV}
                className="flex-1 min-w-[144px] sm:flex-initial h-9 px-3 sm:px-3.5 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-xs sm:text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer text-[var(--nx-ink)] transition-colors"
                title="Ekspor CSV"
              >
                <Download className="w-3.5 h-3.5 text-[var(--nx-ink)] shrink-0" />
                <span>{isAr ? 'تصدير' : 'Ekspor CSV'}</span>
              </button>
              <button
                onClick={() => setIsConfigModalOpen(true)}
                className="flex-1 min-w-[144px] sm:flex-initial h-9 px-3 sm:px-3.5 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-xs sm:text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer text-[var(--nx-ink)] transition-colors"
                title="Konfigurasi Format Email"
              >
                <Settings className="w-3.5 h-3.5 text-[var(--nx-ink)] shrink-0" />
                <span>{isAr ? 'إعدادات البريد' : 'Konfigurasi Email'}</span>
              </button>
              <button
                type="button"
                onClick={handleResetTo10Roles}
                className="flex-1 min-w-[144px] sm:flex-initial h-9 px-3 sm:px-3.5 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-xs sm:text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer text-[var(--nx-ink)] transition-colors"
                title={isAr ? 'إعادة تعيين ومزامنة كافة الـ 145 حساباً رسمياً' : 'Reset dan sinkronkan 145 akun resmi (10 Struktural + 135 Master Pegawai)'}
              >
                <RotateCcw className="w-3.5 h-3.5 text-[var(--nx-ink)] shrink-0" />
                <span>{isAr ? 'إعادة تعيين (145 حساباً)' : 'Reset ke 145 Akun Resmi'}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full">
              {isDemoSession && (
                <button
                  type="button"
                  onClick={async () => {
                    const confirmed = await showNativeConfirm(
                      'Kembalikan daftar akun ke 10 akun uji cepat struktural (Dev Only)? Seluruh akun lain akan direset.',
                      { title: 'Dev: Reset ke 10 Akun Uji', type: 'warning' }
                    );
                    if (!confirmed) return;
                    const demo = userManagementService.resetToCanonicalDemoAccounts();
                    setAccounts(demo);
                    showNativeAlert('Daftar akun direset ke 10 akun uji cepat struktural.');
                  }}
                  className="flex-1 min-w-[144px] sm:flex-initial h-9 px-3 sm:px-3.5 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-xs sm:text-[13px] font-semibold inline-flex items-center justify-center whitespace-nowrap text-[var(--nx-ink)] transition-colors cursor-pointer"
                  title="Dev Mode: Reset ke 10 Akun Uji Cepat"
                >
                  10 Akun (Dev)
                </button>
              )}
              <button
                onClick={handleOpenBulkModal}
                className="flex-1 min-w-[144px] sm:flex-initial h-9 px-3.5 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] text-xs sm:text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
              >
                <UsersRound className="w-3.5 h-3.5 text-[var(--nx-ink)] shrink-0" />
                <span>{isAr ? 'إنشاء حسابات جماعية' : 'Buat Akun Massal'}</span>
              </button>
              <button
                onClick={() => {
                  refreshEmployees();
                  setSingleEmployeeSearch('');
                  setIsSingleModalOpen(true);
                }}
                className="flex-1 min-w-[144px] sm:flex-initial h-9 px-4 rounded-full bg-[#064e3b] dark:bg-emerald-600 hover:bg-[#043d2e] dark:hover:bg-emerald-500 text-white text-xs sm:text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
              >
                <UserPlus className="w-3.5 h-3.5 shrink-0" />
                <span>{isAr ? 'حساب فردي جديد' : 'Buat Akun Perorangan'}</span>
              </button>
            </div>
          </div>
        }
      />

      {/* Cloud Supabase Status & Action Card */}
      <div className="bg-[var(--nx-surface)] p-4 sm:p-5 rounded-[20px] flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border border-[var(--nx-hairline)] text-[var(--nx-ink)] min-w-0">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] flex items-center justify-center shrink-0">
            <Cloud className="w-5 h-5 text-[var(--nx-ink)]" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs sm:text-[13px] font-bold text-[var(--nx-ink)]">
                {isAr ? 'خادم النظام المركزي:' : 'Penyelarasan Server Pusat:'}
              </span>
              <span className="font-mono text-xs text-[var(--nx-ink)] font-semibold nx-tabular">
                {CANONICAL_SUPABASE_PROJECT_REF}
              </span>
              {metrics.pendingSyncCount > 0 ? (
                <button
                  type="button"
                  onClick={handleSyncWithSupabase}
                  className="inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline-strong)] text-[11px] font-semibold text-[var(--nx-ink)] cursor-pointer transition-colors"
                  title="Klik untuk menyinkronkan akun yang belum masuk server pusat"
                >
                  <span className="w-1.5 h-1.5 rounded-full border border-[var(--nx-ink)] bg-transparent shrink-0"></span>
                  <span className="nx-tabular">
                    {isAr
                      ? `${metrics.pendingSyncCount} بانتظار المزامنة`
                      : `${metrics.pendingSyncCount} Belum Tersinkron`}
                  </span>
                </button>
              ) : (
                <span className="inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[11px] font-semibold text-[var(--nx-ink)]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--nx-ink)] shrink-0"></span>
                  <span>{isSupabaseConfigured() ? 'Terhubung' : 'Mode Lokal'}</span>
                </span>
              )}
            </div>
            <p className="text-xs text-[var(--nx-ink)] opacity-85 mt-1 leading-relaxed">
              {isAr
                ? 'مزامنة كافة الحسابات تلقائياً مع خادم النظام المركزي'
                : `Menampilkan ${accounts.length} akun terdaftar • ${metrics.unprovisionedCount} pegawai belum memiliki akun${
                    metrics.pendingSyncCount > 0
                      ? ` • ${metrics.pendingSyncCount} menunggu unggahan ke server pusat`
                      : ' • Diselaraskan langsung dengan sistem pusat yayasan.'
                  }`}
            </p>
          </div>
        </div>

        {import.meta.env.DEV && (
          <div className="flex flex-wrap items-center gap-2 w-full md:w-auto shrink-0">
            <button
              onClick={handleOpenSqlExport}
              className="h-9 px-4 rounded-full bg-[#064e3b] dark:bg-emerald-600 hover:bg-[#043d2e] dark:hover:bg-emerald-500 text-white text-xs sm:text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer w-full sm:w-auto justify-center transition-colors whitespace-nowrap"
            >
              <Database className="w-3.5 h-3.5 shrink-0" />
              <span>Ekspor SQL (auth.users)</span>
            </button>
            <button
              onClick={() => setIsCloudConfigModalOpen(true)}
              className="h-9 px-4 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] text-xs sm:text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer w-full sm:w-auto justify-center transition-colors whitespace-nowrap"
            >
              <Settings className="w-3.5 h-3.5 shrink-0" />
              <span>Koneksi & Anon Key</span>
            </button>
          </div>
        )}
      </div>

      {/* Metrics Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* Total Accounts */}
        <div className="bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-[20px] p-4 sm:p-5 flex items-center justify-between gap-2.5 text-[var(--nx-ink)] h-full min-w-0">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[var(--nx-ink)] opacity-85 truncate">
              {isAr ? 'إجمالي الحسابات' : 'Total Pengguna'}
            </p>
            <h3 className="text-xl sm:text-2xl font-semibold mt-1 text-[var(--nx-ink)] tracking-tight nx-tabular">
              {metrics.total}
            </h3>
            <span className="text-[11px] text-[var(--nx-ink)] opacity-80 mt-0.5 inline-block">
              {isAr ? 'حسابات مسجلة' : 'Akun terdaftar'}
            </span>
          </div>
          <div className="w-9 h-9 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] flex items-center justify-center shrink-0">
            <Users className="w-4 h-4 text-[var(--nx-ink)]" />
          </div>
        </div>

        {/* Active Accounts */}
        <div className="bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-[20px] p-4 sm:p-5 flex items-center justify-between gap-2.5 text-[var(--nx-ink)] h-full min-w-0">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[var(--nx-ink)] opacity-85 truncate">
              {isAr ? 'الحسابات النشطة' : 'Akun Aktif'}
            </p>
            <h3 className="text-xl sm:text-2xl font-semibold mt-1 text-[var(--nx-ink)] tracking-tight nx-tabular">
              {metrics.active}
            </h3>
            <span className="text-[11px] text-[var(--nx-ink)] opacity-80 mt-0.5 inline-block nx-tabular">
              {Math.round((metrics.active / (metrics.total || 1)) * 100)}% {isAr ? 'نشط' : 'aktif'}
            </span>
          </div>
          <div className="w-9 h-9 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] flex items-center justify-center shrink-0">
            <UserCheck className="w-4 h-4 text-[var(--nx-ink)]" />
          </div>
        </div>

        {/* Unprovisioned Employees */}
        <div className="bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-[20px] p-4 sm:p-5 flex items-center justify-between gap-2.5 text-[var(--nx-ink)] h-full min-w-0">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[var(--nx-ink)] opacity-85 truncate">
              {isAr ? 'موظفون بدون حساب' : 'Pegawai Tanpa Akun'}
            </p>
            <h3 className="text-xl sm:text-2xl font-semibold mt-1 text-[var(--nx-ink)] tracking-tight nx-tabular">
              {metrics.unprovisionedCount}
            </h3>
            {metrics.unprovisionedCount > 0 ? (
              <button
                onClick={handleOpenBulkModal}
                className="text-[11px] font-semibold text-[var(--nx-ink)] hover:underline mt-0.5 inline-block cursor-pointer text-start"
              >
                {isAr ? 'إنشاء فوري ←' : 'Buatkan massal →'}
              </button>
            ) : (
              <span className="text-[11px] text-[var(--nx-ink)] opacity-80 mt-0.5 inline-block">
                {isAr ? 'الجميع يملك حساباً' : 'Semua terdaftar'}
              </span>
            )}
          </div>
          <div className="w-9 h-9 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] flex items-center justify-center shrink-0">
            <AlertTriangle className="w-4 h-4 text-[var(--nx-ink)]" />
          </div>
        </div>

        {/* Suspended Accounts */}
        <div className="bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-[20px] p-4 sm:p-5 flex items-center justify-between gap-2.5 text-[var(--nx-ink)] h-full min-w-0">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[var(--nx-ink)] opacity-85 truncate">
              {isAr ? 'الحسابات المعلقة' : 'Akun Ditangguhkan'}
            </p>
            <h3 className="text-xl sm:text-2xl font-semibold mt-1 text-[var(--nx-ink)] tracking-tight nx-tabular">
              {metrics.suspended}
            </h3>
            <span className="text-[11px] text-[var(--nx-ink)] opacity-80 mt-0.5 inline-block">
              {isAr ? 'وصول مقيد' : 'Akses dinonaktifkan'}
            </span>
          </div>
          <div className="w-9 h-9 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] flex items-center justify-center shrink-0">
            <UserX className="w-4 h-4 text-[var(--nx-ink)]" />
          </div>
        </div>
      </div>

      {/* =========================================================================
          PANEL TEMPLATE KREDENSIAL & PASSWORD BOOTSTRAP (READ-ONLY / TERKUNCI)
          ========================================================================= */}
      <div className="bg-[var(--nx-surface)] p-4 sm:p-5 rounded-[20px] border border-[var(--nx-hairline)] text-[var(--nx-ink)] min-w-0">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 min-w-0">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <KeyRound className="w-4 h-4 text-[var(--nx-ink)] shrink-0" />
              <h3 className="text-sm font-bold text-[var(--nx-ink)] uppercase tracking-wide">
                {isAr
                  ? 'قالب البريد الإلكتروني وكلمة المرور الافتراضية'
                  : 'Template Email & Kata Sandi Bootstrap Pegawai'}
              </h3>
              <span className="inline-flex items-center gap-1 h-6 px-2.5 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[10px] font-semibold text-[var(--nx-ink)]">
                <Lock className="w-3 h-3 shrink-0" />
                <span>{isAr ? 'مقفل بشكل دائم' : 'Terkunci'}</span>
              </span>
            </div>
            <p className="text-xs text-[var(--nx-ink)] opacity-85 leading-relaxed">
              {isAr ? (
                <>
                  قالب موحد بدون خيارات:{' '}
                  <span className="font-mono font-semibold">{LOCKED_TEMPLATE_LABELS.domainDisplay}</span>
                  {' • الاسم الكامل + رمز الموظف / الجهاز • كلمة المرور '}
                  <span className="font-mono font-semibold">{bootstrapPassword}</span>
                </>
              ) : (
                <>
                  Template tetap tanpa pilihan: domain{' '}
                  <span className="font-mono font-semibold">{LOCKED_TEMPLATE_LABELS.domainDisplay}</span>
                  {' • awalan '}
                  <span className="font-semibold">{LOCKED_TEMPLATE_LABELS.usernamePatternLabel}</span>
                  {' • kata sandi default terstandarisasi.'}
                </>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto w-full lg:w-auto">
            <div className="h-9 inline-flex items-center gap-2 bg-[var(--nx-field)] px-3.5 rounded-full border border-[var(--nx-hairline)]">
              <span className="text-[11px] font-semibold text-[var(--nx-ink)] opacity-80">
                {isAr ? 'كلمة المرور:' : 'Password:'}
              </span>
              <span className="font-mono font-bold text-xs text-[var(--nx-ink)] tracking-wider">
                {showBootstrapPassword ? bootstrapPassword : '••••••••••••'}
              </span>
              <button
                type="button"
                onClick={() => setShowBootstrapPassword(!showBootstrapPassword)}
                className="w-7 h-7 rounded-full inline-flex items-center justify-center text-[var(--nx-ink)] hover:bg-[var(--nx-surface)] cursor-pointer transition-colors"
                title={showBootstrapPassword ? 'Sembunyikan' : 'Perlihatkan Password'}
                aria-label="Toggle perlihatkan password"
              >
                {showBootstrapPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={handleCopyBootstrapPassword}
                className="w-7 h-7 rounded-full inline-flex items-center justify-center text-[var(--nx-ink)] hover:bg-[var(--nx-surface)] cursor-pointer transition-colors"
                title="Salin Password Bootstrap"
                aria-label="Salin password bootstrap"
              >
                {copiedBootstrap ? (
                  <Check className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Search and Filters Bar */}
      <div className="bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-[20px] p-4 sm:p-5 flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between min-w-0">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 absolute start-3.5 top-1/2 -translate-y-1/2 text-[var(--nx-ink)] pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={
              isAr
                ? 'البحث بالاسم، البريد الإلكتروني، أو رمز الموظف...'
                : 'Cari nama pegawai, email placeholder, atau kode...'
            }
            className="w-full h-9 neuo-search-input rounded-full ps-10 pe-9 text-xs sm:text-[13px] text-[var(--nx-ink)]"
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              className="absolute end-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full inline-flex items-center justify-center text-[var(--nx-ink)] hover:bg-[var(--nx-surface)] cursor-pointer transition-colors"
              title="Hapus pencarian"
              aria-label="Hapus pencarian"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto shrink-0">
          {/* Role Filter */}
          <div className="col-span-2 sm:col-span-1 sm:w-44 min-w-0">
            <NativeSelect
              value={roleFilter}
              onValueChange={(val) => setRoleFilter(val)}
              options={[
                { value: 'all', label: isAr ? 'جميع الأدوار' : 'Semua Peran' },
                ...ALL_ROLES.map((r) => ({
                  value: r,
                  label: ROLE_DISPLAY_NAMES[r],
                })),
              ]}
              size="sm"
              fullWidth
            />
          </div>

          {/* Branch Filter */}
          <div className="min-w-0 sm:w-36">
            <NativeSelect
              value={branchFilter}
              onValueChange={(val) => setBranchFilter(val)}
              options={[
                { value: 'all', label: isAr ? 'جميع الفروع' : 'Semua Cabang' },
                { value: 'ikhwan', label: 'Kampus Ikhwan' },
                { value: 'akhwat', label: 'Kampus Akhwat' },
              ]}
              size="sm"
              fullWidth
            />
          </div>

          {/* Status Filter */}
          <div className="min-w-0 sm:w-36">
            <NativeSelect
              value={statusFilter}
              onValueChange={(val) => setStatusFilter(val)}
              options={[
                { value: 'all', label: isAr ? 'جميع الحالات' : 'Semua Status' },
                { value: 'active', label: isAr ? 'نشط' : 'Aktif' },
                { value: 'suspended', label: isAr ? 'معلق' : 'Ditangguhkan' },
              ]}
              size="sm"
              fullWidth
            />
          </div>

          {(searchTerm || roleFilter !== 'all' || statusFilter !== 'all' || branchFilter !== 'all') && (
            <button
              onClick={() => {
                setSearchTerm('');
                setRoleFilter('all');
                setStatusFilter('all');
                setBranchFilter('all');
              }}
              className="col-span-2 sm:col-span-1 h-9 px-3.5 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-xs sm:text-[13px] font-semibold text-[var(--nx-ink)] cursor-pointer inline-flex items-center justify-center whitespace-nowrap transition-colors"
            >
              Reset Filter
            </button>
          )}
        </div>
      </div>

      {/* Users Table Card */}
      <div className="bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-[20px] overflow-hidden text-[var(--nx-ink)] min-w-0">
        {filteredAccounts.length > 0 && renderTableSlider('top')}

        <div className="p-4 border-b border-[var(--nx-hairline)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold text-[var(--nx-ink)]">
              {isAr ? 'قائمة حسابات المستخدمين' : 'Daftar Akun Pengguna'}
            </h3>
            <span className="text-[11px] font-semibold text-[var(--nx-ink)] nx-tabular">
              · {filteredAccounts.length} akun
            </span>
          </div>
          <span className="text-[11px] text-[var(--nx-ink)] hidden sm:inline">
            Domain: <strong className="text-[var(--nx-ink)]">@{emailConfig.domain}</strong>
          </span>
        </div>

        {filteredAccounts.length === 0 ? (
          <div className="p-12 text-center">
            <Users className="w-9 h-9 text-[var(--nx-ink)] mx-auto mb-3" />
            <h4 className="text-sm font-bold text-[var(--nx-ink)]">
              {isAr ? 'لا توجد نتائج مطابقة' : 'Tidak Ada Akun Pengguna'}
            </h4>
            <p className="text-xs text-[var(--nx-ink)] mt-1 max-w-sm mx-auto">
              {searchTerm || roleFilter !== 'all'
                ? 'Coba sesuaikan kata kunci pencarian atau reset filter yang sedang aktif.'
                : 'Mulai buat akun perorangan atau generate massal dari database pegawai yang sudah masuk.'}
            </p>
          </div>
        ) : (
          <>
            {/* Desktop & Tablet Table View */}
            <div
              ref={tableContainerRef}
              onScroll={handleTableContainerScroll}
              className="hidden md:block overflow-x-auto"
              style={{ scrollBehavior: 'smooth' }}
            >
              <table className="min-w-[1150px] w-full text-start border-collapse">
                <thead>
                  <tr className="border-b border-[var(--nx-hairline)] bg-[var(--nx-field)] text-[11px] font-semibold text-[var(--nx-ink)] uppercase tracking-wider whitespace-nowrap">
                    <th className="py-3 px-4 min-w-[220px]">{isAr ? 'المستخدم' : 'Nama Pengguna'}</th>
                    <th className="py-3 px-4 min-w-[220px]">{isAr ? 'البريد الإلكتروني' : 'Email Placeholder'}</th>
                    <th className="py-3 px-4 min-w-[160px]">{isAr ? 'الدور' : 'Peran (Role)'}</th>
                    <th className="py-3 px-4 min-w-[170px]">{isAr ? 'الفرع' : 'Cabang'}</th>
                    <th className="py-3 px-4 min-w-[190px]">{isAr ? 'كلمة المرور الابتدائية' : 'Password Bootstrap'}</th>
                    <th className="py-3 px-4 min-w-[110px]">{isAr ? 'الحالة' : 'Status'}</th>
                    <th className="py-3 px-4 text-end min-w-[120px]">{isAr ? 'الإجراءات' : 'Aksi'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--nx-hairline)] text-xs text-[var(--nx-ink)]">
                  {getAccountRenderRows(paginatedAccounts).map(({ acc, rowKey }) => {
                    const isSuspended = acc.status === 'suspended';
                    return (
                      <tr
                        key={rowKey}
                        className="hover:bg-[var(--nx-surface-soft)] transition-colors"
                      >
                        {/* Name & Code */}
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] flex items-center justify-center font-bold text-xs text-[var(--nx-ink)] shrink-0">
                              {acc.full_name.charAt(0).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <p className="font-bold text-[var(--nx-ink)] truncate">
                                {acc.full_name}
                              </p>
                              <p className="text-[11px] text-[var(--nx-ink)] opacity-80 font-mono nx-tabular">
                                {acc.employee_code || acc.id}
                              </p>
                            </div>
                          </div>
                        </td>

                        {/* Email */}
                        <td className="py-3.5 px-4 font-mono text-[11px]">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[var(--nx-ink)] font-medium">
                              {acc.email}
                            </span>
                            {acc.is_placeholder_email && (
                              <span className="text-[10px] font-medium text-[var(--nx-ink)]">
                                · Placeholder
                              </span>
                            )}
                            {acc.synced_with_supabase && (
                              <span
                                className="text-[10px] font-semibold text-[var(--nx-ink)] inline-flex items-center gap-1"
                                title="Tersinkronisasi dengan sistem database pusat"
                              >
                                <span>· Tersinkron</span>
                                <Check className="w-3 h-3" />
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Role Badges */}
                        <td className="py-3.5 px-4">
                          {(() => {
                            const roleList =
                              acc.role_codes && acc.role_codes.length > 0
                                ? acc.role_codes
                                : [acc.role_code];
                            return (
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 max-w-xs">
                                <span className="text-xs font-semibold text-[var(--nx-ink)]">
                                  {roleList.map((rCode) => ROLE_DISPLAY_NAMES[rCode] || rCode).join(', ')}
                                </span>
                                {roleList.length > 1 && (
                                  <span className="text-[10px] font-semibold text-[var(--nx-ink)] whitespace-nowrap nx-tabular">
                                    · Merangkap {roleList.length} Peran
                                  </span>
                                )}
                              </div>
                            );
                          })()}
                        </td>

                        {/* Branch */}
                        <td className="py-3.5 px-4 text-[var(--nx-ink)] text-[11px] whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <Building2 className="w-3.5 h-3.5 shrink-0" />
                            <span>{acc.branch_name || 'Kampus Utama'}</span>
                          </div>
                        </td>

                        {/* Password Bootstrap */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="inline-flex items-center gap-2 text-xs font-mono">
                            <KeyRound className="w-3.5 h-3.5 text-[var(--nx-ink)] shrink-0" />
                            <span className="font-semibold text-[var(--nx-ink)] select-all">
                              {acc.initial_password || bootstrapPassword || '—'}
                            </span>
                            {(acc.initial_password || bootstrapPassword) && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleCopyAccountPassword(
                                    acc.initial_password || bootstrapPassword,
                                    acc.id
                                  )
                                }
                                className="w-7 h-7 rounded-full inline-flex items-center justify-center text-[var(--nx-ink)] hover:bg-[var(--nx-field)] transition-colors cursor-pointer ms-0.5"
                                title="Salin Password Bootstrap Akun Ini"
                              >
                                {copiedAccountId === acc.id ? (
                                  <Check className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                            )}
                          </div>
                        </td>

                        {/* Status */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--nx-ink)]">
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                isSuspended ? 'border border-[var(--nx-ink)] bg-transparent' : 'bg-[var(--nx-ink)]'
                              }`}
                            />
                            <span>{isSuspended ? 'Ditangguhkan' : 'Aktif'}</span>
                          </span>
                        </td>

                        {/* Actions */}
                        <td className="py-3.5 px-4 text-end whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            {canJump && (
                              <button
                                type="button"
                                onClick={() => handleJumpToAccount(acc)}
                                data-testid={`user-table-jump-btn-${acc.id}`}
                                className="w-8 h-8 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] hover:bg-[var(--nx-field)] inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
                                title={
                                  isAr
                                    ? `الدخول كـ ${acc.full_name}`
                                    : `Jump ke Portal ${acc.full_name} (${acc.role_name || acc.role_code})`
                                }
                              >
                                <Compass className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleOpenRoleModal(acc)}
                              data-testid={`user-table-role-btn-${acc.id}`}
                              className="w-8 h-8 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] hover:bg-[var(--nx-field)] inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
                              title={
                                isAr
                                  ? 'إدارة الأدوار (Role)'
                                  : isSuperAdmin(currentRoles)
                                  ? 'Kelola / Konfigurasi Peran Akun'
                                  : 'Lihat Peran Akun'
                              }
                              aria-label={`Kelola peran akun ${acc.full_name}`}
                            >
                              <ShieldCheck className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleResetPassword(acc)}
                              className="w-8 h-8 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] hover:bg-[var(--nx-field)] inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
                              title={isAr ? 'إعادة تعيين كلمة المرور' : 'Reset Kata Sandi'}
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleToggleStatus(acc)}
                              className="w-8 h-8 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] hover:bg-[var(--nx-field)] inline-flex items-center justify-center transition-colors cursor-pointer text-[var(--nx-ink)] shrink-0"
                              title={
                                isSuspended
                                  ? (isAr ? 'تفعيل الحساب' : 'Aktifkan Akun')
                                  : (isAr ? 'تعليق الحساب' : 'Tangguhkan Akun')
                              }
                            >
                              {isSuspended ? (
                                <UserCheck className="w-3.5 h-3.5" />
                              ) : (
                                <UserX className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              onClick={() => handleDeleteAccount(acc)}
                              disabled={isDeletingId === acc.id}
                              className="w-8 h-8 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] hover:bg-[var(--nx-field)] inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
                              title={isAr ? 'حذف الحساب' : 'Hapus Akun'}
                              aria-label={isAr ? `حذف ${acc.full_name}` : `Hapus akun ${acc.full_name}`}
                            >
                              {isDeletingId === acc.id ? (
                                <RefreshCw className="w-3.5 h-3.5 animate-spin text-[var(--nx-ink)]" />
                              ) : (
                                <Trash2 className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Bottom Table Slider for easy horizontal navigation at the end of the table */}
            {paginatedAccounts.length > 5 && renderTableSlider('bottom')}

            {/* Mobile Card List View */}
            <div className="md:hidden divide-y divide-[var(--nx-hairline)]">
              {getAccountRenderRows(paginatedAccounts).map(({ acc, rowKey }) => {
                const isSuspended = acc.status === 'suspended';
                return (
                  <div key={`mobile-card-${rowKey}`} className="p-4 space-y-3 text-[var(--nx-ink)]">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] flex items-center justify-center font-bold text-xs text-[var(--nx-ink)] shrink-0">
                          {acc.full_name.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="font-bold text-[var(--nx-ink)] truncate text-xs sm:text-[13px]">
                            {acc.full_name}
                          </p>
                          <p className="text-[11px] text-[var(--nx-ink)] opacity-80 font-mono nx-tabular">
                            {acc.employee_code || acc.id}
                          </p>
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[10px] font-semibold shrink-0 text-[var(--nx-ink)]">
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            isSuspended ? 'border border-[var(--nx-ink)] bg-transparent' : 'bg-[var(--nx-ink)]'
                          }`}
                        />
                        {isSuspended ? 'Ditangguhkan' : 'Aktif'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                      <span className="text-[var(--nx-ink)] font-medium break-all">
                        {acc.email}
                      </span>
                      {acc.is_placeholder_email && (
                        <span className="text-[10px] font-medium text-[var(--nx-ink)] opacity-80">
                          · Placeholder
                        </span>
                      )}
                      {acc.synced_with_supabase && (
                        <span className="text-[10px] font-semibold text-[var(--nx-ink)] inline-flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-[var(--nx-ink)] shrink-0" />
                          <span>Tersinkron</span>
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px] flex-wrap">
                      {(() => {
                        const roleList =
                          acc.role_codes && acc.role_codes.length > 0
                            ? acc.role_codes
                            : [acc.role_code];
                        return (
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="font-semibold text-[var(--nx-ink)] text-[11px]">
                              {roleList.map((rCode) => ROLE_DISPLAY_NAMES[rCode] || rCode).join(', ')}
                            </span>
                            {roleList.length > 1 && (
                              <span className="text-[10px] font-semibold text-[var(--nx-ink)] nx-tabular">
                                · Merangkap {roleList.length} Peran
                              </span>
                            )}
                          </div>
                        );
                      })()}
                      <div className="flex items-center gap-1.5 text-[var(--nx-ink)] opacity-85">
                        <Building2 className="w-3.5 h-3.5 shrink-0" />
                        <span>{acc.branch_name || 'Kampus Utama'}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[var(--nx-hairline)]">
                      <div className="inline-flex items-center gap-1.5 text-xs font-mono">
                        <KeyRound className="w-3.5 h-3.5 text-[var(--nx-ink)] shrink-0" />
                        <span className="font-semibold text-[var(--nx-ink)] select-all">
                          {acc.initial_password || bootstrapPassword || '—'}
                        </span>
                        {(acc.initial_password || bootstrapPassword) && (
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyAccountPassword(
                                acc.initial_password || bootstrapPassword,
                                acc.id
                              )
                            }
                            className="w-7 h-7 rounded-full inline-flex items-center justify-center text-[var(--nx-ink)] hover:bg-[var(--nx-field)] transition-colors cursor-pointer"
                            title="Salin Password"
                          >
                            {copiedAccountId === acc.id ? (
                              <Check className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        {canJump && (
                          <button
                            type="button"
                            onClick={() => handleJumpToAccount(acc)}
                            data-testid={`user-card-jump-btn-${acc.id}`}
                            className="w-8 h-8 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] hover:bg-[var(--nx-field)] inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
                            title={
                              isAr
                                ? `الدخول كـ ${acc.full_name}`
                                : `Jump ke Portal ${acc.full_name} (${acc.role_name || acc.role_code})`
                            }
                          >
                            <Compass className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleOpenRoleModal(acc)}
                          data-testid={`user-card-role-btn-${acc.id}`}
                          className="w-8 h-8 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] hover:bg-[var(--nx-field)] inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
                          title="Kelola Peran Akun"
                          aria-label={`Kelola peran akun ${acc.full_name}`}
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleResetPassword(acc)}
                          className="w-8 h-8 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] hover:bg-[var(--nx-field)] inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
                          title={isAr ? 'إعادة تعيين كلمة المرور' : 'Reset Kata Sandi'}
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleToggleStatus(acc)}
                          className="w-8 h-8 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] hover:bg-[var(--nx-field)] text-[var(--nx-ink)] inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
                          title={
                            isSuspended
                              ? (isAr ? 'تفعيل الحساب' : 'Aktifkan Akun')
                              : (isAr ? 'تعليق الحساب' : 'Tangguhkan Akun')
                          }
                        >
                          {isSuspended ? (
                            <UserCheck className="w-3.5 h-3.5" />
                          ) : (
                            <UserX className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          onClick={() => handleDeleteAccount(acc)}
                          disabled={isDeletingId === acc.id}
                          className="w-8 h-8 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] hover:bg-[var(--nx-field)] inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
                          title={isAr ? 'حذف الحساب' : 'Hapus Akun'}
                          aria-label={isAr ? `حذف ${acc.full_name}` : `Hapus akun ${acc.full_name}`}
                        >
                          {isDeletingId === acc.id ? (
                            <RefreshCw className="w-3.5 h-3.5 animate-spin text-[var(--nx-ink)]" />
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <TablePaginationFooter
              totalItems={filteredAccounts.length}
              currentPage={currentPage}
              totalPages={totalPages}
              pageSize={pageSize}
              onPageChange={setCurrentPage}
              onPageSizeChange={setPageSize}
              itemLabelId="total akun"
              itemLabelAr="حساب"
              isAr={isAr}
              testIdPrefix="users-pagination"
            />
          </>
        )}
      </div>

      {/* =========================================================================
          MODAL: Single User Account Creation
          ========================================================================= */}
      {isSingleModalOpen && (
        <ModalPortal>
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/45 overflow-y-auto animate-fadeIn"
          >
          <div
            className="w-full max-w-lg rounded-t-[28px] sm:rounded-[24px] p-5 sm:p-6 border border-[var(--nx-hairline)] [box-shadow:var(--nx-shadow-menu)] relative bg-[var(--nx-surface)] text-[var(--nx-ink)] max-h-[90dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-4 border-b border-[var(--nx-hairline)]">
              <div className="flex items-center gap-2.5">
                <UserPlus className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
                <div>
                  <h3 className="text-sm font-bold text-[var(--nx-ink)]">
                    {isAr ? 'إنشاء حساب مستخدم فردي' : 'Buat Akun Perorangan'}
                  </h3>
                  <p className="text-[11px] text-[var(--nx-ink)]">
                    Hubungkan akun dengan data pegawai yang sudah masuk atau input mandiri
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsSingleModalOpen(false)}
                className="w-9 h-9 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] hover:bg-[var(--nx-surface-pressed)] inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSingleAccount} className="space-y-4 pt-4">
              {/* Select Employee Link with Search Box */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-bold text-[var(--nx-ink)]">
                    Pilih Pegawai (Opsional)
                  </label>
                  <span className="text-[10px] text-[var(--nx-ink)] font-medium nx-tabular">
                    {singleEmployeeSearch
                      ? `${filteredSingleEmployeeOptions.length - 1} cocok ditemukan`
                      : `${employees.length} pegawai terdaftar`}
                  </span>
                </div>

                {/* Instant Search Box in Modal */}
                <div className="relative mb-2">
                  <Search className="w-3.5 h-3.5 absolute start-3 top-1/2 -translate-y-1/2 text-[var(--nx-ink)] pointer-events-none" />
                  <input
                    type="text"
                    data-prevent-form-submit-on-enter="true"
                    value={singleEmployeeSearch}
                    onChange={(e) => setSingleEmployeeSearch(e.target.value)}
                    placeholder="Ketik nama, NIP, atau kode pegawai untuk memfilter..."
                    className="w-full h-9 neuo-search-input ps-9 pe-8 text-xs text-[var(--nx-ink)] rounded-full"
                  />
                  {singleEmployeeSearch && (
                    <button
                      type="button"
                      onClick={() => setSingleEmployeeSearch('')}
                      className="absolute end-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full inline-flex items-center justify-center text-xs text-[var(--nx-ink)] hover:bg-[var(--nx-surface)] cursor-pointer"
                      title="Hapus pencarian"
                      aria-label="Hapus pencarian"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <NativeSelect
                  searchable
                  searchPlaceholder="Cari dalam daftar dropdown..."
                  value={selectedSingleEmployeeId}
                  onValueChange={(val) => handleSelectSingleEmployee(val)}
                  options={filteredSingleEmployeeOptions}
                  fullWidth
                  size="sm"
                  menuClassName="z-[150]"
                />
                <p className="text-[10px] text-[var(--nx-ink)] mt-1">
                  Memilih pegawai akan otomatis mengisi nama lengkap, saran email placeholder, dan peran.
                </p>
              </div>

              {/* Full Name */}
              <div>
                <label className="block text-xs font-bold text-[var(--nx-ink)] mb-1.5">
                  Nama Lengkap <span className="text-[var(--nx-ink)]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={singlePayload.full_name}
                  onChange={(e) => setSinglePayload((p) => ({ ...p, full_name: e.target.value }))}
                  placeholder="Contoh: Ustadz Ahmad Fauzi, M.Pd."
                  className="w-full rounded-xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] px-3.5 py-2.5 text-xs text-[var(--nx-ink)] placeholder:text-[var(--nx-ink)]/60 focus:outline-none focus:border-[var(--nx-focus)]"
                />
              </div>

              {/* Placeholder Email */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-[var(--nx-ink)]">
                    Alamat Email Placeholder <span className="text-[var(--nx-ink)]">*</span>
                  </label>
                  <span className="text-[10px] text-[var(--nx-ink)] font-semibold">
                    Domain @{emailConfig.domain}
                  </span>
                </div>
                <input
                  type="email"
                  required
                  value={singlePayload.email}
                  onChange={(e) => setSinglePayload((p) => ({ ...p, email: e.target.value }))}
                  placeholder={`muhammad.rizki.042@${emailConfig.domain}`}
                  className="w-full rounded-xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] px-3.5 py-2.5 text-xs font-mono text-[var(--nx-ink)] placeholder:text-[var(--nx-ink)]/60 focus:outline-none focus:border-[var(--nx-focus)]"
                />
                <p className="text-[10px] text-[var(--nx-ink)] mt-1">
                  Email placeholder digunakan untuk login awal akun sebelum email resmi dikonfigurasi pegawai.
                </p>
              </div>

              {/* Super Admin Multi-Role Toggle Option */}
              {isSuperAdmin(currentRoles) && (
                <div className="p-3.5 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-[var(--nx-ink)] flex items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={isSingleMultiRoleActive}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setIsSingleMultiRoleActive(checked);
                          if (checked && singleMultiRoles.length === 0) {
                            setSingleMultiRoles([singlePayload.role_code]);
                          }
                        }}
                        className="rounded border-[var(--nx-hairline-strong)] accent-[#064e3b] dark:accent-emerald-500 w-4 h-4 cursor-pointer"
                      />
                      <span>Aktifkan Perangkapan Peran (Multi-Role)</span>
                    </label>
                    <span className="text-[10px] text-[var(--nx-ink)] opacity-80 font-semibold shrink-0">
                      Khusus Super Admin
                    </span>
                  </div>

                  {isSingleMultiRoleActive && (
                    <div className="space-y-1.5 pt-1">
                      <p className="text-[11px] text-[var(--nx-ink)] opacity-85">
                        Pilih semua peran yang dirangkap akun baru ini (akan memiliki akses ke seluruh menu dari peran yang dipilih):
                      </p>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                        {ALL_ROLES.map((r) => {
                          const isChecked = singleMultiRoles.includes(r);
                          return (
                            <label
                              key={r}
                              className={`flex items-center gap-2 p-2 rounded-xl border text-xs cursor-pointer select-none transition-colors ${
                                isChecked
                                  ? 'bg-[var(--nx-surface)] border-[var(--nx-ink)] ring-1 ring-[var(--nx-ink)] font-semibold text-[var(--nx-ink)]'
                                  : 'bg-[var(--nx-surface)] border-[var(--nx-hairline)] text-[var(--nx-ink)] hover:border-[var(--nx-hairline-strong)]'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => {
                                  setSingleMultiRoles((prev) => {
                                    if (prev.includes(r)) {
                                      if (prev.length <= 1) return prev;
                                      return prev.filter((item) => item !== r);
                                    }
                                    return [...prev, r];
                                  });
                                }}
                                className="rounded border-[var(--nx-hairline-strong)] accent-[#064e3b] dark:accent-emerald-500 w-3.5 h-3.5 cursor-pointer"
                              />
                              <span className="truncate">{ROLE_DISPLAY_NAMES[r]}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Role Assignment */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[var(--nx-ink)] mb-1.5">
                    {isSingleMultiRoleActive ? 'Peran Utama (Primary Role)' : 'Peran Otorisasi (Role)'}{' '}
                    <span className="text-[var(--nx-ink)]">*</span>
                  </label>
                  <NativeSelect
                    value={singlePayload.role_code}
                    onValueChange={(val) => {
                      const newRole = val as RoleCode;
                      setSinglePayload((p) => ({ ...p, role_code: newRole }));
                      if (isSingleMultiRoleActive && !singleMultiRoles.includes(newRole)) {
                        setSingleMultiRoles((prev) => [newRole, ...prev]);
                      }
                    }}
                    options={ALL_ROLES.map((r) => ({
                      value: r,
                      label: ROLE_DISPLAY_NAMES[r],
                    }))}
                    fullWidth
                    size="sm"
                    menuClassName="z-[150]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-bold text-[var(--nx-ink)]">
                      Kata Sandi Bootstrap Awal
                    </label>
                    <span className="text-[10px] text-[var(--nx-ink)] font-semibold">
                      {bootstrapPassword ? `Default: ${bootstrapPassword}` : 'Min. 8 karakter'}
                    </span>
                  </div>
                  <input
                    type="text"
                    value={singlePayload.initial_password}
                    onChange={(e) =>
                      setSinglePayload((p) => ({ ...p, initial_password: e.target.value }))
                    }
                    placeholder="Minimal 8 karakter"
                    className="w-full rounded-xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] px-3.5 py-2.5 text-xs font-mono text-[var(--nx-ink)] placeholder:text-[var(--nx-ink)]/60 focus:outline-none focus:border-[var(--nx-focus)]"
                  />
                </div>
              </div>

              {/* Footer */}
              <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-[var(--nx-hairline)]">
                <button
                  type="button"
                  onClick={() => setIsSingleModalOpen(false)}
                  className="h-9 px-4 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-xs font-semibold text-[var(--nx-ink)] inline-flex items-center justify-center transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="h-9 px-5 rounded-full bg-[#064e3b] hover:bg-[#053f30] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center transition-colors cursor-pointer"
                >
                  Simpan &amp; Buat Akun
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* =========================================================================
          MODAL: Bulk User Accounts Creation
          ========================================================================= */}
      {isBulkModalOpen && (
        <ModalPortal>
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/45 overflow-y-auto animate-fadeIn"
          >
          <div
            className="w-full max-w-3xl rounded-t-[28px] sm:rounded-[24px] p-5 sm:p-6 border border-[var(--nx-hairline)] [box-shadow:var(--nx-shadow-menu)] relative bg-[var(--nx-surface)] text-[var(--nx-ink)] max-h-[92dvh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between pb-4 border-b border-[var(--nx-hairline)] shrink-0">
              <div className="flex items-center gap-2.5">
                <UsersRound className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
                <div>
                  <h3 className="text-sm font-bold text-[var(--nx-ink)]">
                    {isAr ? 'توليد حسابات المستخدمين جماعياً' : 'Buat Akun Pengguna Massal'}
                  </h3>
                  <p className="text-[11px] text-[var(--nx-ink)]">
                    Sistem mendeteksi seluruh database pegawai yang telah masuk untuk dibuatkan akun placeholder
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsBulkModalOpen(false)}
                className="w-9 h-9 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] hover:bg-[var(--nx-surface-pressed)] inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Hardcoded Bulk Template Summary */}
            <div className="p-3.5 bg-[var(--nx-field)] border border-[var(--nx-hairline)] rounded-2xl my-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 shrink-0 text-xs">
              <div>
                <span className="block font-bold text-[var(--nx-ink)] text-[10px] uppercase">
                  {isAr ? 'نطاق البريد' : 'Domain Placeholder'}
                </span>
                <span className="font-mono font-bold text-[var(--nx-ink)]">@{emailConfig.domain}</span>
              </div>
              <div>
                <span className="block font-bold text-[var(--nx-ink)] text-[10px] uppercase">
                  {isAr ? 'تنسيق اسم المستخدم' : 'Format Email Resmi'}
                </span>
                <span className="font-semibold text-[var(--nx-ink)]">
                  {isAr
                    ? 'الاسم الكامل + الرمز / معرف الجهاز'
                    : 'Nama Lengkap + Kode / ID Mesin (muhammad.rizki.042)'}
                </span>
              </div>
              <div>
                <span className="block font-bold text-[var(--nx-ink)] text-[10px] uppercase">
                  {isAr ? 'كلمة المرور الافتراضية' : 'Kata Sandi Default'}
                </span>
                <span className="font-mono font-bold text-[var(--nx-ink)]">
                  {DEFAULT_BOOTSTRAP_PASSWORD}
                </span>
              </div>
              <div>
                <span className="block font-bold text-[var(--nx-ink)] text-[10px] uppercase">
                  {isAr ? 'الكشف التلقائي للدور' : 'Deteksi Peran Otomatis'}
                </span>
                <span className="font-semibold text-[var(--nx-ink)]">
                  {isAr ? 'نشط (حسب المسمى الوظيفي)' : 'Aktif (Sesuai Jabatan)'}
                </span>
              </div>
            </div>

            {/* Candidate List Controls */}
            <div className="flex items-center justify-between pb-2 shrink-0 flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-[var(--nx-ink)] nx-tabular">
                  Pilih Pegawai ({bulkCandidates.filter((c) => c.selected && !c.has_existing_account).length} terpilih)
                </span>
                <button
                  type="button"
                  onClick={() => handleSelectAllCandidates(true)}
                  className="text-[11px] text-[var(--nx-ink)] hover:underline font-semibold cursor-pointer"
                >
                  Pilih Semua
                </button>
                <span className="text-[var(--nx-ink)]">•</span>
                <button
                  type="button"
                  onClick={() => handleSelectAllCandidates(false)}
                  className="text-[11px] text-[var(--nx-ink)] hover:underline font-semibold cursor-pointer"
                >
                  Lepas Semua
                </button>
              </div>

              <label className="flex items-center gap-2 text-xs text-[var(--nx-ink)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={bulkFilterOnlyValid}
                  onChange={(e) => setBulkFilterOnlyValid(e.target.checked)}
                  className="rounded border-[var(--nx-hairline-strong)] accent-[#064e3b] dark:accent-emerald-500 cursor-pointer"
                />
                <span>Hanya yang belum berakun</span>
              </label>
            </div>

            {/* Candidate Rows Scroll Container */}
            <div className="flex-1 overflow-y-auto bg-[var(--nx-field)] border border-[var(--nx-hairline)] rounded-2xl p-2 space-y-1.5 min-h-[220px]">
              {bulkCandidates
                .filter((c) => (bulkFilterOnlyValid ? !c.has_existing_account : true))
                .map((cand) => {
                  const disabled = cand.has_existing_account;
                  return (
                    <div
                      key={cand.employee_id}
                      onClick={() => !disabled && handleToggleCandidate(cand.employee_id)}
                      className={`p-3 rounded-xl border flex items-center justify-between gap-3 text-xs transition-colors ${
                        disabled
                          ? 'opacity-50 border-transparent bg-[var(--nx-surface)]'
                          : cand.selected
                          ? 'border-[var(--nx-ink)] ring-1 ring-[var(--nx-ink)] bg-[var(--nx-surface)] cursor-pointer'
                          : 'border-[var(--nx-hairline)] bg-[var(--nx-surface)] hover:border-[var(--nx-hairline-strong)] cursor-pointer'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          disabled={disabled}
                          checked={cand.selected && !disabled}
                          onChange={() => handleToggleCandidate(cand.employee_id)}
                          className="accent-[#064e3b] dark:accent-emerald-500 border-[var(--nx-hairline-strong)] rounded cursor-pointer"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-[var(--nx-ink)]">
                              {cand.full_name}
                            </span>
                            <span className="text-[10px] font-mono text-[var(--nx-ink)] nx-tabular">
                              {cand.employee_code}
                            </span>
                          </div>
                          <p className="text-[11px] text-[var(--nx-ink)] truncate">
                            {cand.position_name || 'Pegawai'} • {cand.branch_name}
                          </p>
                        </div>
                      </div>

                      <div className="text-end shrink-0">
                        {disabled ? (
                          <span className="text-[11px] font-medium text-[var(--nx-ink)]">
                            Sudah Memiliki Akun
                          </span>
                        ) : (
                          <div>
                            <span className="font-mono font-bold text-[var(--nx-ink)] text-[11px] block">
                              {cand.suggested_email}
                            </span>
                            <span className="text-[10px] text-[var(--nx-ink)]">
                              Peran: {ROLE_DISPLAY_NAMES[cand.suggested_role]}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between gap-2.5 pt-4 border-t border-[var(--nx-hairline)] mt-4 shrink-0">
              <button
                type="button"
                onClick={() => setIsBulkModalOpen(false)}
                className="h-9 px-4 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-xs font-semibold text-[var(--nx-ink)] inline-flex items-center justify-center transition-colors cursor-pointer"
              >
                Tutup
              </button>
              <button
                type="button"
                onClick={handleExecuteBulkCreation}
                disabled={isGeneratingBulk}
                className="h-9 px-5 rounded-full bg-[#064e3b] hover:bg-[#053f30] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span className="nx-tabular">
                  {isGeneratingBulk
                    ? 'Memproses Pembuatan...'
                    : `Buatkan ${
                        bulkCandidates.filter((c) => c.selected && !c.has_existing_account).length
                      } Akun Sekarang`}
                </span>
              </button>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* =========================================================================
          MODAL: Placeholder Email Domain Configuration
          ========================================================================= */}
      {isConfigModalOpen && (
        <ModalPortal>
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/45 overflow-y-auto animate-fadeIn"
          >
          <div
            className="w-full max-w-md rounded-t-[28px] sm:rounded-[24px] p-5 sm:p-6 border border-[var(--nx-hairline)] [box-shadow:var(--nx-shadow-menu)] relative bg-[var(--nx-surface)] text-[var(--nx-ink)] max-h-[92dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-4 border-b border-[var(--nx-hairline)]">
              <div className="flex items-center gap-2.5">
                <Settings className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
                <div>
                  <h3 className="text-sm font-bold text-[var(--nx-ink)]">
                    {isAr ? 'قالب البريد الإلكتروني الافتراضي' : 'Konfigurasi Email Placeholder'}
                  </h3>
                  <p className="text-[11px] text-[var(--nx-ink)] opacity-85">
                    {isAr
                      ? 'قالب نظام ثابت ومقفل بدون خيارات تعديل'
                      : 'Template permanen terkunci tanpa opsi pilihan'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsConfigModalOpen(false)}
                className="w-9 h-9 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] hover:bg-[var(--nx-surface-pressed)] inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3.5 pt-4 text-xs">
              {/* Locked Template Notice */}
              <div className="p-3 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] flex items-start gap-2.5">
                <Lock className="w-4 h-4 text-[var(--nx-ink)] shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <span className="font-bold text-[var(--nx-ink)] block">
                    {isAr ? 'قالب النظام مقفل بشكل دائم' : 'Template Kredensial Terkunci Sistem'}
                  </span>
                  <p className="text-[11px] text-[var(--nx-ink)] opacity-85 leading-relaxed">
                    {isAr
                      ? 'يتم تطبيق النطاق وصيغة اسم المستخدم وكلمة المرور تلقائياً لجميع الحسابات الجديدة ومزامنة Supabase.'
                      : 'Domain, format awalan username, dan kata sandi awal ditetapkan seragam tanpa opsi perubahan.'}
                  </p>
                </div>
              </div>

              {/* 1. Domain (Read-Only) */}
              <div className="p-3.5 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[var(--nx-ink)]">
                    {isAr ? 'نطاق المؤسسة / المدرسة' : 'Domain Organisasi / Sekolah'}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--nx-ink)] opacity-80">
                    <Lock className="w-3 h-3" />
                    <span>{isAr ? 'مقفل' : 'Terkunci'}</span>
                  </span>
                </div>
                <p className="font-mono text-sm font-bold text-[var(--nx-ink)]" dir="ltr">
                  {LOCKED_TEMPLATE_LABELS.domainDisplay}
                </p>
                <p className="text-[10px] text-[var(--nx-ink)] opacity-80">
                  {isAr
                    ? 'تستخدم كافة حسابات الموظفين النطاق الرسمي للمؤسسة تلقائياً.'
                    : 'Semua akun pegawai yang dibuat otomatis menggunakan akhiran domain resmi ini.'}
                </p>
              </div>

              {/* 2. Username Prefix Format (Read-Only) */}
              <div className="p-3.5 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[var(--nx-ink)]">
                    {isAr ? 'تنسيق بادئة اسم المستخدم' : 'Format Awalan Nama Pengguna (Username)'}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--nx-ink)] opacity-80">
                    <Lock className="w-3 h-3" />
                    <span>{isAr ? 'مقفل' : 'Terkunci'}</span>
                  </span>
                </div>
                <p className="font-semibold text-[var(--nx-ink)]">
                  {isAr
                    ? 'الاسم الكامل + رمز الموظف / معرف الجهاز'
                    : LOCKED_TEMPLATE_LABELS.usernamePatternLabel}
                </p>
                <p className="font-mono text-[11px] text-[var(--nx-ink)] opacity-85" dir="ltr">
                  {LOCKED_TEMPLATE_LABELS.usernameExample}
                </p>
              </div>

              {/* 3. Hardcoded Password (Read-Only) */}
              <div className="p-3.5 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[var(--nx-ink)]">
                    {isAr ? 'كلمة المرور الافتراضية' : 'Kata Sandi Bootstrap Default'}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--nx-ink)] opacity-80">
                    <Lock className="w-3 h-3" />
                    <span>{LOCKED_TEMPLATE_LABELS.passwordPatternLabel}</span>
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-sm font-bold text-[var(--nx-ink)]" dir="ltr">
                    {LOCKED_TEMPLATE_LABELS.defaultPassword}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyBootstrapPassword}
                    className="h-7 px-2.5 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline-strong)] inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--nx-ink)] cursor-pointer transition-colors"
                    title="Salin kata sandi default"
                  >
                    {copiedBootstrap ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedBootstrap ? 'Disalin' : 'Salin'}</span>
                  </button>
                </div>
              </div>

              {/* 4. Role Auto-Detection Status (Read-Only) */}
              <div className="p-3.5 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] flex items-center justify-between gap-3">
                <div>
                  <span className="font-bold text-[var(--nx-ink)] block">
                    {isAr ? 'اكتشاف الدور تلقائياً من المسمى الوظيفي' : 'Deteksi Peran Otomatis dari Jabatan'}
                  </span>
                  <span className="text-[10px] text-[var(--nx-ink)] opacity-80">
                    {isAr
                      ? 'تعيين الأدوار الإدارية تلقائياً عند التوليد الجماعي'
                      : 'Aktif permanen berdasarkan jabatan & unit penugasan pegawai'}
                  </span>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[10px] font-bold text-[var(--nx-ink)] shrink-0">
                  {isAr ? 'مفعّل' : 'Aktif'}
                </span>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-[var(--nx-hairline)]">
                <button
                  type="button"
                  onClick={() => setIsConfigModalOpen(false)}
                  className="h-9 px-5 rounded-full bg-[#064e3b] hover:bg-[#053f30] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center transition-colors cursor-pointer"
                >
                  {isAr ? 'إغلاق' : 'Tutup'}
                </button>
              </div>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* =========================================================================
          MODAL: Reset Password Result Modal
          ========================================================================= */}
      {resetModalData && (
        <ModalPortal>
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/45 overflow-y-auto animate-fadeIn"
          >
          <div
            className="w-full max-w-sm rounded-t-[28px] sm:rounded-[24px] p-5 sm:p-6 border border-[var(--nx-hairline)] [box-shadow:var(--nx-shadow-menu)] relative bg-[var(--nx-surface)] text-[var(--nx-ink)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-center">
              <KeyRound className="w-7 h-7 text-[var(--nx-ink)] mx-auto mb-3" />
              <h3 className="text-sm font-bold text-[var(--nx-ink)]">
                Kata Sandi Baru Berhasil Dibuat
              </h3>
              <p className="text-xs text-[var(--nx-ink)] mt-1">
                Kredensial untuk <strong className="text-[var(--nx-ink)]">{resetModalData.account.full_name}</strong>
              </p>
            </div>

            <div className="p-3.5 bg-[var(--nx-field)] border border-[var(--nx-hairline)] rounded-2xl my-4 text-center">
              <span className="text-[10px] text-[var(--nx-ink)] uppercase font-bold block mb-1">
                Kata Sandi Sementara
              </span>
              <span className="font-mono text-base font-bold text-[var(--nx-ink)] select-all">
                {resetModalData.tempPassword}
              </span>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(resetModalData.tempPassword);
                  setResetModalData((prev) => (prev ? { ...prev, copied: true } : null));
                  setTimeout(() => {
                    setResetModalData((prev) => (prev ? { ...prev, copied: false } : null));
                  }, 2000);
                }}
                className="w-full h-9 px-4 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-xs font-semibold text-[var(--nx-ink)] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                {resetModalData.copied ? (
                  <>
                    <Check className="w-4 h-4 text-[var(--nx-ink)]" />
                    <span className="text-[var(--nx-ink)]">Berhasil Disalin!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>Salin Kata Sandi</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setResetModalData(null)}
                className="w-full h-9 px-4 rounded-full bg-[#064e3b] hover:bg-[#053f30] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center transition-colors cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* =========================================================================
          MODAL: Ekspor SQL Supabase (auth.users & profiles)
          ========================================================================= */}
      {import.meta.env.DEV && isSqlExportModalOpen && (
        <ModalPortal>
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-[130] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/45 overflow-y-auto animate-fadeIn"
          >
          <div
            className="w-full max-w-2xl rounded-t-[28px] sm:rounded-[24px] p-5 sm:p-6 border border-[var(--nx-hairline)] [box-shadow:var(--nx-shadow-menu)] relative bg-[var(--nx-surface)] text-[var(--nx-ink)] max-h-[90dvh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between pb-4 border-b border-[var(--nx-hairline)]">
              <div className="flex items-center gap-2.5">
                <Database className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
                <div>
                  <h3 className="text-sm font-bold text-[var(--nx-ink)]">
                    Ekspor Script SQL Supabase (auth.users &amp; profiles)
                  </h3>
                  <p className="text-[11px] text-[var(--nx-ink)] nx-tabular">
                    Solusi 100% instan &amp; andal untuk mendaftarkan {accounts.length} akun ke menu Authentication &gt; Users
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsSqlExportModalOpen(false)}
                className="w-9 h-9 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] hover:bg-[var(--nx-surface-pressed)] inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Content Body */}
            <div className="space-y-4 pt-4 overflow-y-auto flex-1 pe-1">
              {/* Instructions banner */}
              <div className="p-3.5 bg-[var(--nx-field)] rounded-2xl border border-[var(--nx-hairline)] text-xs space-y-2">
                <div className="flex items-center gap-2 text-[var(--nx-ink)] font-bold">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Panduan Menjalankan Script di Supabase Cloud:</span>
                </div>
                <ol className="list-decimal list-inside space-y-1 text-[var(--nx-ink)] ps-1">
                  <li>
                    Salin script SQL di bawah ini atau klik <strong>Unduh File .sql</strong>.
                  </li>
                  <li>
                    Buka{' '}
                    <a
                      href={`https://supabase.com/dashboard/project/${CANONICAL_SUPABASE_PROJECT_REF}/sql`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[var(--nx-ink)] font-bold inline-flex items-center gap-1 hover:underline"
                    >
                      Supabase SQL Editor ({CANONICAL_SUPABASE_PROJECT_REF})
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </li>
                  <li>
                    Klik <strong>New Query</strong>, tempel (paste) seluruh script ini, lalu klik tombol <strong>RUN</strong>.
                  </li>
                  <li>
                    Semua akun langsung aktif di menu <strong>Authentication &gt; Users</strong> dan <strong>public.profiles</strong> dengan password default: <code className="font-bold text-[var(--nx-ink)]">{bootstrapPassword}</code>!
                  </li>
                </ol>
              </div>

              {/* Action Buttons row */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopySql}
                  className="h-9 px-4 rounded-full bg-[#064e3b] hover:bg-[#053f30] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  {copiedSql ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-300" />
                      <span>Script SQL Berhasil Disalin!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      <span>Salin Seluruh SQL ke Clipboard</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleDownloadSql}
                  className="h-9 px-4 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-xs font-semibold text-[var(--nx-ink)] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Unduh File seed_auth_users.sql</span>
                </button>

                <a
                  href={`https://supabase.com/dashboard/project/${CANONICAL_SUPABASE_PROJECT_REF}/sql`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-9 px-4 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer text-[var(--nx-ink)] ms-auto transition-colors"
                >
                  <span>Buka Supabase SQL Editor</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>

              {/* SQL Preview Box */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[11px] font-bold text-[var(--nx-ink)] uppercase nx-tabular">
                    Preview Script SQL ({accounts.length} Akun)
                  </label>
                  <span className="text-[10px] text-[var(--nx-ink)] font-mono nx-tabular">
                    {(sqlContent.length / 1024).toFixed(1)} KB
                  </span>
                </div>
                <textarea
                  readOnly
                  value={sqlContent}
                  rows={10}
                  className="w-full p-3 font-mono text-[11px] text-[var(--nx-ink)] rounded-xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] select-all leading-relaxed focus:outline-none focus:border-[var(--nx-focus)]"
                />
              </div>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-[var(--nx-hairline)] mt-2">
              <button
                type="button"
                onClick={() => setIsSqlExportModalOpen(false)}
                className="h-9 px-5 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-xs font-semibold text-[var(--nx-ink)] inline-flex items-center justify-center transition-colors cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* =========================================================================
          MODAL: Pengaturan Koneksi Supabase Cloud
          ========================================================================= */}
      {import.meta.env.DEV && isCloudConfigModalOpen && (
        <ModalPortal>
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-[130] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/45 overflow-y-auto animate-fadeIn"
          >
          <div
            className="w-full max-w-lg rounded-t-[28px] sm:rounded-[24px] p-5 sm:p-6 border border-[var(--nx-hairline)] [box-shadow:var(--nx-shadow-menu)] relative bg-[var(--nx-surface)] text-[var(--nx-ink)] max-h-[92dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between pb-4 border-b border-[var(--nx-hairline)]">
              <div className="flex items-center gap-2.5">
                <Server className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
                <div>
                  <h3 className="text-sm font-bold text-[var(--nx-ink)]">
                    Pengaturan Koneksi Supabase Cloud
                  </h3>
                  <p className="text-[11px] text-[var(--nx-ink)]">
                    Konfigurasi URL Proyek dan Publishable / Anon Key untuk HTTP API sync
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsCloudConfigModalOpen(false)}
                className="w-9 h-9 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] hover:bg-[var(--nx-surface-pressed)] inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="space-y-4 pt-4">
              <div>
                <label className="block text-xs font-bold text-[var(--nx-ink)] mb-1">
                  Supabase Project URL
                </label>
                <input
                  type="text"
                  value={configUrlInput}
                  onChange={(e) => setConfigUrlInput(e.target.value)}
                  placeholder={CANONICAL_SUPABASE_PROJECT_URL}
                  className="w-full px-3.5 py-2 text-xs font-mono text-[var(--nx-ink)] rounded-xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] placeholder:text-[var(--nx-ink)]/60 focus:outline-none focus:border-[var(--nx-focus)]"
                />
                <p className="text-[10px] text-[var(--nx-ink)] mt-1">
                  Target default: <code className="text-[var(--nx-ink)] font-semibold">{CANONICAL_SUPABASE_PROJECT_URL}</code>
                </p>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-[var(--nx-ink)]">
                    Supabase Publishable / Anon Key
                  </label>
                  <a
                    href={`https://supabase.com/dashboard/project/${CANONICAL_SUPABASE_PROJECT_REF}/settings/api-keys`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] text-[var(--nx-ink)] hover:underline inline-flex items-center gap-1"
                  >
                    Dapatkan Key di Dashboard
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <div className="relative">
                  <input
                    type={showConfigKey ? 'text' : 'password'}
                    value={configKeyInput}
                    onChange={(e) => setConfigKeyInput(e.target.value)}
                    placeholder="sb_publishable_... atau eyJhbGciOi..."
                    className="w-full ps-3.5 pe-10 py-2 text-xs font-mono text-[var(--nx-ink)] rounded-xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] placeholder:text-[var(--nx-ink)]/60 focus:outline-none focus:border-[var(--nx-focus)]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfigKey(!showConfigKey)}
                    className="absolute end-3 top-1/2 -translate-y-1/2 text-[var(--nx-ink)] cursor-pointer"
                  >
                    {showConfigKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-[10px] text-[var(--nx-ink)] mt-1">
                  Dibutuhkan jika Anda ingin menyinkronkan akun langsung melalui tombol web tanpa membuka SQL Editor.
                </p>
              </div>

              {/* Test connection result */}
              {connectionTestResult && (
                <div
                  className="p-3.5 rounded-2xl border border-[var(--nx-hairline)] bg-[var(--nx-field)] text-[var(--nx-ink)] text-xs flex items-start gap-2.5"
                >
                  {connectionTestResult.connected ? (
                    <CheckCircle2 className="w-4 h-4 text-[var(--nx-ink)] shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-[var(--nx-ink)] shrink-0 mt-0.5" />
                  )}
                  <div>
                    <span className="font-bold nx-tabular">
                      {connectionTestResult.connected
                        ? `Koneksi Berhasil (${connectionTestResult.latencyMs}ms)`
                        : 'Koneksi Gagal / Perlu Anon Key'}
                    </span>
                    {connectionTestResult.error && (
                      <p className="text-[11px] text-[var(--nx-ink)] mt-0.5">{connectionTestResult.error}</p>
                    )}
                  </div>
                </div>
              )}

              {/* Action buttons */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleTestCloudConnection}
                    disabled={testingConnection}
                    className="h-9 px-3.5 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-xs font-semibold text-[var(--nx-ink)] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${testingConnection ? 'animate-spin' : ''}`} />
                    <span>{testingConnection ? 'Menguji...' : 'Uji Koneksi'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleResetCloudConfig}
                    className="h-9 px-3.5 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] hover:border-[var(--nx-ink)] text-xs text-[var(--nx-ink)] font-semibold inline-flex items-center justify-center transition-colors cursor-pointer"
                  >
                    Reset Default
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsCloudConfigModalOpen(false)}
                    className="h-9 px-4 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-xs font-semibold text-[var(--nx-ink)] inline-flex items-center justify-center transition-colors cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveCloudConfig}
                    className="h-9 px-4 rounded-full bg-[#064e3b] hover:bg-[#053f30] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center transition-colors cursor-pointer"
                  >
                    Simpan
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* =========================================================================
          PROGRESS MODAL: Syncing All Accounts to Supabase
          ========================================================================= */}
      {syncProgress && (
        <ModalPortal>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="sync-progress-title"
            className="fixed inset-0 z-[140] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/45 overflow-y-auto animate-fadeIn"
          >
          <div className="w-full max-w-md rounded-t-[28px] sm:rounded-[24px] p-6 border border-[var(--nx-hairline)] [box-shadow:var(--nx-shadow-menu)] relative bg-[var(--nx-surface)] text-[var(--nx-ink)] text-center space-y-4">
            <button
              type="button"
              onClick={handleRequestCancelSync}
              disabled={isCancellingSync}
              className="absolute top-4 end-4 h-9 w-9 rounded-full bg-[var(--nx-field)] text-[var(--nx-ink)] hover:bg-[var(--nx-surface-pressed)] inline-flex items-center justify-center transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nx-focus)] cursor-pointer disabled:opacity-50"
              aria-label={isAr ? 'إلغاء المزامنة' : 'Batalkan sinkronisasi'}
            >
              <X className="w-4 h-4" />
            </button>
            <RefreshCw className="w-7 h-7 animate-spin text-[var(--nx-ink)] mx-auto" />
            <div>
              <h3 id="sync-progress-title" className="text-sm font-bold text-[var(--nx-ink)]">
                Menyinkronkan Akun ke Supabase...
              </h3>
              <p className="text-xs text-[var(--nx-ink)] mt-1 nx-tabular">
                Sedang memproses {syncProgress.current} dari {syncProgress.total} akun
              </p>
              <p className="font-mono text-[11px] text-[var(--nx-ink)] truncate max-w-xs mx-auto mt-0.5">
                {syncProgress.email}
              </p>
            </div>
            {/* Progress bar */}
            <div className="w-full h-2 bg-[var(--nx-field)] border border-[var(--nx-hairline)] rounded-full overflow-hidden">
              <div
                className="h-full bg-[var(--nx-ink)] transition-all duration-200"
                style={{
                  width: `${Math.round((syncProgress.current / Math.max(1, syncProgress.total)) * 100)}%`,
                }}
              />
            </div>
            <div className="flex flex-col items-center gap-2">
              <span className="text-[11px] font-bold text-[var(--nx-ink)] nx-tabular">
                {Math.round((syncProgress.current / Math.max(1, syncProgress.total)) * 100)}% Selesai
              </span>
              <button
                type="button"
                onClick={handleRequestCancelSync}
                disabled={isCancellingSync}
                className="h-9 px-4 rounded-full border border-[var(--nx-hairline-strong)] bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] text-xs font-semibold text-[var(--nx-ink)] transition-colors cursor-pointer disabled:opacity-50"
              >
                {isCancellingSync
                  ? isAr
                    ? 'جارٍ الإلغاء...'
                    : 'Membatalkan...'
                  : isAr
                  ? 'إلغاء المزامنة'
                  : 'Batalkan Sinkronisasi'}
              </button>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* =========================================================================
          MODAL: Kelola Peran Akun (Multi-Role Configuration)
          ========================================================================= */}
      {isRoleModalOpen && selectedAccountForRole && (
        <ModalPortal>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="role-modal-title"
            className="fixed inset-0 z-[130] flex items-end sm:items-center justify-center p-0 sm:p-5 bg-black/45 overflow-y-auto animate-fadeIn"
            onClick={() => setIsRoleModalOpen(false)}
          >
          <div
            className="w-full max-w-lg rounded-t-[28px] sm:rounded-[24px] border border-[var(--nx-hairline)] [box-shadow:var(--nx-shadow-menu)] overflow-hidden max-h-[92dvh] flex flex-col animate-scaleIn bg-[var(--nx-surface)] text-[var(--nx-ink)]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-[var(--nx-hairline)] flex items-center justify-between shrink-0 bg-[var(--nx-surface)]">
              <div className="flex items-center gap-3">
                <ShieldCheck className="w-6 h-6 text-[var(--nx-ink)] shrink-0" />
                <div>
                  <h2 id="role-modal-title" className="text-sm sm:text-base font-bold text-[var(--nx-ink)]">
                    Kelola Peran Akun Pengguna
                  </h2>
                  <p className="text-[11px] text-[var(--nx-ink)]">
                    {selectedAccountForRole.full_name} ({selectedAccountForRole.email})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsRoleModalOpen(false)}
                className="w-9 h-9 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] hover:bg-[var(--nx-surface-pressed)] inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-5 space-y-4 overflow-y-auto flex-1 text-xs">
              {roleModalError && (
                <div className="p-3 rounded-xl bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] font-semibold animate-fadeIn flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{roleModalError}</span>
                </div>
              )}

              {/* User Context Card */}
              <div className="p-3.5 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[var(--nx-ink)]">Kode Pegawai / ID:</span>
                  <span className="font-mono font-bold text-[var(--nx-ink)] nx-tabular">
                    {selectedAccountForRole.employee_code || selectedAccountForRole.id}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[var(--nx-ink)]">Cabang / Kampus:</span>
                  <span className="font-semibold text-[var(--nx-ink)]">
                    {selectedAccountForRole.branch_name || 'Kampus Utama'}
                  </span>
                </div>
              </div>

              {/* Synchronization Mode Banner (Live vs Local/Demo) */}
              {roleSyncCapability.mode === 'live' && roleSyncCapability.canMutateRemote ? (
                <div
                  data-testid="role-modal-sync-banner-live"
                  className="p-3 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] space-y-1"
                >
                  <div className="flex items-center gap-2 font-bold text-xs text-[var(--nx-ink)]">
                    <Database className="w-4 h-4 shrink-0" />
                    <span>Terhubung — Data Tersinkron Otomatis</span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-[var(--nx-ink)]">
                    Perubahan peran akun akan langsung disimpan secara otomatis ke sistem kepegawaian yayasan.
                  </p>
                </div>
              ) : (
                <div
                  data-testid="role-modal-sync-banner-local"
                  className="p-3 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] space-y-1"
                >
                  <div className="flex items-center gap-2 font-bold text-xs text-[var(--nx-ink)]">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Mode Lokal — Tidak Tersinkron ke Production</span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-[var(--nx-ink)]">
                    {roleSyncCapability.reason ||
                      'Perubahan pada mode lokal hanya disimpan di browser ini dan tidak mengubah database production.'}
                  </p>
                </div>
              )}

              {/* Multi-role policy notice */}
              {isSuperAdmin(currentRoles) ? (
                <div className="p-3.5 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] space-y-1">
                  <div className="flex items-center gap-2 font-bold text-xs text-[var(--nx-ink)]">
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span>Otoritas Super Admin: Perangkapan Peran (Multi-Role)</span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-[var(--nx-ink)]">
                    Sebagai Super Admin, Anda berwenang memilih satu atau beberapa peran sekaligus untuk merangkap hak akses akun ini. Pengguna akan secara otomatis memiliki seluruh menu navigasi dan wewenang dari setiap peran yang dipegangnya.
                  </p>
                </div>
              ) : (
                <div className="p-3.5 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] space-y-1">
                  <div className="flex items-center gap-2 font-bold text-xs text-[var(--nx-ink)]">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Kebijakan Keamanan Peran Yayasan</span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-[var(--nx-ink)]">
                    Khusus perangkapan beberapa peran (multi-role), hanya <strong>Super Admin</strong> yang memiliki wewenang untuk mengatur atau mengonfigurasinya.
                    {selectedRoles.length > 1
                      ? ' Akun ini sedang merangkap beberapa peran sehingga modifikasi peran hanya dapat dilakukan oleh Super Admin.'
                      : ' Anda hanya dapat memilih satu peran tunggal standar.'}
                  </p>
                </div>
              )}

              {/* Role Checkboxes / Options */}
              <div className="space-y-2">
                <label className="font-bold text-[var(--nx-ink)] block">
                  Pilih Peran yang Dipegang:
                </label>
                <div className="space-y-2">
                  {ALL_ROLES.map((rCode) => {
                    const isChecked = selectedRoles.includes(rCode);
                    const isLockedForNonSuper =
                      !isSuperAdmin(currentRoles) &&
                      (selectedRoles.length > 1 || (isChecked && selectedRoles.length > 1));

                    return (
                      <label
                        key={rCode}
                        className={`flex items-start gap-3 p-3 rounded-2xl border transition-all cursor-pointer select-none ${
                          isChecked
                            ? 'bg-[var(--nx-surface)] border-[var(--nx-ink)] ring-1 ring-[var(--nx-ink)] text-[var(--nx-ink)]'
                            : 'bg-[var(--nx-surface)] border-[var(--nx-hairline)] text-[var(--nx-ink)] hover:border-[var(--nx-hairline-strong)]'
                        } ${isLockedForNonSuper ? 'opacity-60 cursor-not-allowed' : ''}`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          disabled={
                            isLockedForNonSuper ||
                            (!isSuperAdmin(currentRoles) && !isChecked && selectedRoles.length >= 1)
                          }
                          onChange={() => {
                            if (!isSuperAdmin(currentRoles)) {
                              setSelectedRoles([rCode]);
                            } else {
                              handleToggleRoleSelection(rCode);
                            }
                          }}
                          className="mt-0.5 w-4 h-4 accent-[#064e3b] dark:accent-emerald-500 rounded border-[var(--nx-hairline-strong)] cursor-pointer disabled:cursor-not-allowed"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-xs text-[var(--nx-ink)]">
                              {ROLE_DISPLAY_NAMES[rCode]}
                            </span>
                            {isChecked && (
                              <span className="text-[10px] font-bold text-[var(--nx-ink)] shrink-0">
                                Aktif
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-[var(--nx-ink)] mt-0.5">
                            {ROLE_DESCRIPTIONS[rCode] || 'Hak akses operasional modul terkait'}
                          </p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Live Summary of Permitted Menus */}
              <div className="p-3.5 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-1.5">
                <div className="font-bold text-[11px] text-[var(--nx-ink)] flex items-center gap-1.5 nx-tabular">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Hak Akses Menu yang Akan Dimiliki ({selectedRoles.length} Peran):</span>
                </div>
                <p className="text-[11px] font-medium text-[var(--nx-ink)] leading-relaxed">
                  {getAggregatedMenuNames(selectedRoles).join(' · ')}
                </p>
              </div>
            </div>

            {/* Footer */}
            <div className="px-5 py-3.5 border-t border-[var(--nx-hairline)] flex items-center justify-end gap-2.5 bg-[var(--nx-surface)] shrink-0">
              <button
                type="button"
                onClick={() => setIsRoleModalOpen(false)}
                disabled={isSavingRoles}
                className="h-9 px-4 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-xs font-semibold text-[var(--nx-ink)] inline-flex items-center justify-center transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSaveRoles}
                disabled={
                  isSavingRoles ||
                  selectedRoles.length === 0 ||
                  (import.meta.env.PROD && !roleSyncCapability.canMutateRemote) ||
                  (!isSuperAdmin(currentRoles) &&
                    (selectedRoles.length > 1 ||
                      (selectedAccountForRole.role_codes &&
                        selectedAccountForRole.role_codes.length > 1)))
                }
                className="h-9 px-4 rounded-full text-xs font-semibold text-white bg-[#064e3b] hover:bg-[#053f30] dark:bg-emerald-600 dark:hover:bg-emerald-500 transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{isSavingRoles ? 'Menyimpan...' : 'Simpan Perubahan Peran'}</span>
              </button>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* PDF Export Modal */}
      <UserPdfExportModal
        isOpen={isPdfModalOpen}
        onClose={() => setIsPdfModalOpen(false)}
        accounts={accounts}
        employees={employees}
        institutionName={activeInstitution?.name || 'Yayasan Pondok Pesantren At-Tibyan'}
        currentUserFullName={currentProfile?.full_name || 'Admin Sistem'}
      />
    </div>
  );
}
