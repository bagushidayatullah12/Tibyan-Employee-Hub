import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  supabase,
  isSupabaseConfigured,
  saveActiveSupabaseConfig,
  clearActiveSupabaseConfig,
  CANONICAL_SUPABASE_PROJECT_URL,
} from '../lib/supabase';
import { authService } from '../modules/auth/authService';
import { userManagementService } from '../services/userManagementService';
import { useAuthStore, DEFAULT_INSTITUTIONS } from '../stores/useAuthStore';
import { useUIStore } from '../stores/useUIStore';
import type { Profile, RoleAssignment } from '../types/auth';
import type { UserAccount } from '../types/userManagement';

const SAMPLE_VALID_JWT =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.' +
  'eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJpamlYmFld21obGJuemdueXVvZSIsInJvbGUiOiJhbm9uIiwiaWF0IjoxNzAwMDAwMDAwLCJleHAiOjIwMDAwMDAwMDB9.' +
  'signature_padding_for_valid_jwt_length_verification_1234567890';

const SUPER_ADMIN_ROLES: RoleAssignment[] = [
  {
    id: 'ra-sa-1',
    profile_id: 'aaaaaaaa-0095-0000-0000-000000000095',
    role_id: 'role-sa',
    role_code: 'super_admin',
    role_name: 'Super Admin',
    institution_id: null,
    scope_type: 'global',
    scope_id: null,
    created_at: '2026-10-29T00:00:00.000Z',
  },
];

const PEGAWAI_ROLES: RoleAssignment[] = [
  {
    id: 'ra-peg-1',
    profile_id: 'aaaaaaaa-0095-0000-0000-000000000095',
    role_id: 'role-peg',
    role_code: 'pegawai',
    role_name: 'Pegawai / Guru',
    institution_id: '11111111-1111-1111-1111-111111111111',
    scope_type: 'institution',
    scope_id: '11111111-1111-1111-1111-111111111111',
    created_at: '2026-10-29T00:00:00.000Z',
  },
];

describe('Role Synchronization Between Localhost & Production', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    clearActiveSupabaseConfig();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    clearActiveSupabaseConfig();
    vi.restoreAllMocks();
  });

  it('1. getSyncCapability accurately distinguishes Local/Demo mode from Live Super Admin mode', () => {
    // Default unconfigured state (.env placeholder key)
    expect(isSupabaseConfigured()).toBe(false);
    const unconfiguredCap = userManagementService.getSyncCapability({
      isDemoSession: false,
      roles: SUPER_ADMIN_ROLES,
    });
    expect(unconfiguredCap.mode).toBe('local');
    expect(unconfiguredCap.canMutateRemote).toBe(false);
    expect(unconfiguredCap.reason).toContain('Anon Key JWT');

    // Configure valid JWT key, but still in Demo session
    saveActiveSupabaseConfig(CANONICAL_SUPABASE_PROJECT_URL, SAMPLE_VALID_JWT);
    expect(isSupabaseConfigured()).toBe(true);

    const demoCap = userManagementService.getSyncCapability({
      isDemoSession: true,
      roles: SUPER_ADMIN_ROLES,
    });
    expect(demoCap.mode).toBe('local');
    expect(demoCap.canMutateRemote).toBe(false);
    expect(demoCap.reason).toContain('Mode Demo/Lokal');

    // Live session, but non-Super Admin role
    const nonSuperLiveCap = userManagementService.getSyncCapability({
      isDemoSession: false,
      roles: PEGAWAI_ROLES,
    });
    expect(nonSuperLiveCap.mode).toBe('live');
    expect(nonSuperLiveCap.canMutateRemote).toBe(false);
    expect(nonSuperLiveCap.reason).toContain('Hanya Super Admin');

    // Live session with Super Admin role
    const liveSuperCap = userManagementService.getSyncCapability({
      isDemoSession: false,
      roles: SUPER_ADMIN_ROLES,
    });
    expect(liveSuperCap.mode).toBe('live');
    expect(liveSuperCap.canMutateRemote).toBe(true);
    expect(liveSuperCap.reason).toBeUndefined();
  });

  it('2. syncAccountToSupabase returns { success: false, skipped: true } when Supabase is not configured', async () => {
    expect(isSupabaseConfigured()).toBe(false);

    const sampleAccount: UserAccount = {
      id: 'acc-local-only',
      profile_id: 'prof-local-only',
      full_name: 'Pegawai Lokal',
      email: 'lokal@attibyan.sch.id',
      institution_id: '11111111-1111-1111-1111-111111111111',
      branch_name: 'Ponpes At Tibyan Ikhwan',
      role_code: 'pegawai',
      role_codes: ['pegawai'],
      role_name: 'Pegawai / Guru',
      status: 'active',
      is_placeholder_email: true,
      synced_with_supabase: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const res = await userManagementService.syncAccountToSupabase(sampleAccount);
    expect(res.success).toBe(false);
    expect(res.skipped).toBe(true);
    expect(res.error).toContain('SUPABASE_NOT_CONFIGURED');
  });

  it('3. setRolesRemote calls set_profile_roles RPC and updates local cache ONLY after remote success', async () => {
    saveActiveSupabaseConfig(CANONICAL_SUPABASE_PROJECT_URL, SAMPLE_VALID_JWT);

    const targetProfileId = 'aaaaaaaa-0095-0000-0000-000000000095';
    const initialAccount: UserAccount = {
      id: 'usr-bagus-canonical',
      profile_id: targetProfileId,
      employee_id: 'emp-095',
      employee_code: 'TYB-IKH-260040',
      full_name: 'BAGUS HIDAYATULLAH, S.Pd.',
      email: 'bagus.hidayatullah.040@attibyan.sch.id',
      institution_id: '11111111-1111-1111-1111-111111111111',
      branch_name: 'Ponpes At Tibyan Ikhwan',
      role_code: 'pegawai',
      role_codes: ['pegawai'],
      role_name: 'Pegawai / Guru',
      status: 'active',
      is_placeholder_email: false,
      synced_with_supabase: false,
      created_at: '2026-10-29T00:00:00.000Z',
      updated_at: '2026-10-29T00:00:00.000Z',
    };
    userManagementService.saveUserAccounts([initialAccount]);

    const rpcSpy = vi.spyOn(supabase, 'rpc').mockResolvedValueOnce({
      data: {
        success: true,
        profile_id: targetProfileId,
        email: 'bagus.hidayatullah.040@attibyan.sch.id',
        assigned_roles: ['super_admin', 'admin_hr', 'pegawai'],
      },
      error: null,
      count: null,
      status: 200,
      statusText: 'OK',
    } as never);

    const result = await userManagementService.setRolesRemote(
      {
        profileId: targetProfileId,
        email: initialAccount.email,
        accountId: initialAccount.id,
      },
      ['pegawai', 'super_admin', 'admin_hr'],
      initialAccount.institution_id,
      'Pengujian sinkronisasi multi-role ke production'
    );

    expect(rpcSpy).toHaveBeenCalledTimes(1);
    expect(rpcSpy).toHaveBeenCalledWith('set_profile_roles', {
      p_profile_id: targetProfileId,
      p_role_codes: ['super_admin', 'admin_hr', 'pegawai'],
      p_institution_id: '11111111-1111-1111-1111-111111111111',
      p_reason: 'Pengujian sinkronisasi multi-role ke production',
    });

    expect(result.profileId).toBe(targetProfileId);
    expect(result.roleCodes).toEqual(['super_admin', 'admin_hr', 'pegawai']);

    const updatedAccount = userManagementService
      .getUserAccounts()
      .find((a) => a.id === 'usr-bagus-canonical');
    expect(updatedAccount).toBeDefined();
    expect(updatedAccount?.role_code).toBe('super_admin');
    expect(updatedAccount?.role_codes).toEqual(['super_admin', 'admin_hr', 'pegawai']);
    expect(updatedAccount?.synced_with_supabase).toBe(true);
  });

  it('4. setRolesRemote throws error and does NOT mutate localStorage when RPC fails', async () => {
    saveActiveSupabaseConfig(CANONICAL_SUPABASE_PROJECT_URL, SAMPLE_VALID_JWT);

    const targetProfileId = 'aaaaaaaa-0095-0000-0000-000000000095';
    const initialAccount: UserAccount = {
      id: 'usr-bagus-canonical',
      profile_id: targetProfileId,
      full_name: 'BAGUS HIDAYATULLAH, S.Pd.',
      email: 'bagus.hidayatullah.040@attibyan.sch.id',
      institution_id: '11111111-1111-1111-1111-111111111111',
      branch_name: 'Ponpes At Tibyan Ikhwan',
      role_code: 'super_admin',
      role_codes: ['super_admin', 'pegawai'],
      role_name: 'Super Admin, Pegawai / Guru',
      status: 'active',
      is_placeholder_email: false,
      synced_with_supabase: true,
      created_at: '2026-10-29T00:00:00.000Z',
      updated_at: '2026-10-29T00:00:00.000Z',
    };
    userManagementService.saveUserAccounts([initialAccount]);

    vi.spyOn(supabase, 'rpc').mockResolvedValueOnce({
      data: null,
      error: {
        code: 'P0001',
        message: 'LAST_SUPER_ADMIN: Tidak dapat mencabut peran Super Admin terakhir di sistem.',
        details: '',
        hint: '',
      },
      count: null,
      status: 400,
      statusText: 'Bad Request',
    } as never);

    await expect(
      userManagementService.setRolesRemote(
        {
          profileId: targetProfileId,
          email: initialAccount.email,
          accountId: initialAccount.id,
        },
        ['pegawai'],
        initialAccount.institution_id
      )
    ).rejects.toThrow(/LAST_SUPER_ADMIN/);

    // Verify local storage was NOT mutated
    const unchanged = userManagementService
      .getUserAccounts()
      .find((a) => a.id === 'usr-bagus-canonical');
    expect(unchanged?.role_code).toBe('super_admin');
    expect(unchanged?.role_codes).toEqual(['super_admin', 'pegawai']);
  });

  it('5. useAuthStore in Live Mode uses database role_assignments as single source of truth and updates on refreshRoles()', async () => {
    saveActiveSupabaseConfig(CANONICAL_SUPABASE_PROJECT_URL, SAMPLE_VALID_JWT);

    const liveProfile: Profile = {
      id: 'aaaaaaaa-0095-0000-0000-000000000095',
      auth_user_id: 'a0000000-0000-0000-0000-000000000095',
      institution_id: '11111111-1111-1111-1111-111111111111',
      employee_id: 'bbbbbbbb-0095-0000-0000-000000000095',
      full_name: 'BAGUS HIDAYATULLAH, S.Pd.',
      email: 'bagus.hidayatullah.040@attibyan.sch.id',
      phone: '081200000095',
      avatar_url: null,
      status: 'active',
      preferred_language: 'id',
      preferred_theme: 'system',
      created_at: '2026-10-29T00:00:00.000Z',
      updated_at: '2026-10-29T00:00:00.000Z',
    };

    // Start in Live session with only 'pegawai' role
    useAuthStore.setState({
      profile: liveProfile,
      roles: PEGAWAI_ROLES,
      institutions: DEFAULT_INSTITUTIONS,
      activeInstitution: DEFAULT_INSTITUTIONS[0],
      primaryDashboard: 'employee',
      shellKind: 'employee',
      isAuthenticated: true,
      isDemoSession: false,
      isImpersonating: false,
      isLoading: false,
      error: null,
    });
    useUIStore.getState().setActiveViewMode('employee');

    // Simulate role mutation on another device/origin (e.g. localhost -> production)
    vi.spyOn(authService, 'getRoleAssignments').mockResolvedValueOnce([
      ...SUPER_ADMIN_ROLES,
      ...PEGAWAI_ROLES,
    ]);

    await useAuthStore.getState().refreshRoles();

    const updatedState = useAuthStore.getState();
    expect(updatedState.isDemoSession).toBe(false);
    expect(updatedState.assignedRoles.map((r) => r.role_code)).toEqual(['super_admin', 'pegawai']);
    expect(updatedState.activeRoleCode).toBe('super_admin');
    expect(updatedState.roles.map((r) => r.role_code)).toEqual(['super_admin']);
    expect(updatedState.primaryDashboard).toBe('super_admin');
    expect(updatedState.shellKind).toBe('admin');
    expect(useUIStore.getState().activeViewMode).toBe('admin');
  });

  it('6. Dynamic Supabase client proxy reinitializes immediately when Anon Key is saved', () => {
    expect(isSupabaseConfigured()).toBe(false);
    saveActiveSupabaseConfig(CANONICAL_SUPABASE_PROJECT_URL, SAMPLE_VALID_JWT);
    expect(isSupabaseConfigured()).toBe(true);
    clearActiveSupabaseConfig();
    expect(isSupabaseConfigured()).toBe(false);
  });

  it('7. Migration 019_role_sync_hardening.sql enforces security invariants and canonical profile deduplication', () => {
    const migrationPath = path.resolve(
      process.cwd(),
      'supabase/migrations/019_role_sync_hardening.sql'
    );
    expect(fs.existsSync(migrationPath)).toBe(true);

    const sql = fs.readFileSync(migrationPath, 'utf-8');
    // Revokes anon access on role mutation RPCs
    expect(sql).toContain(
      'REVOKE EXECUTE ON FUNCTION public.assign_user_roles(TEXT, TEXT[], UUID) FROM anon, PUBLIC;'
    );
    expect(sql).toContain(
      'REVOKE EXECUTE ON FUNCTION public.set_profile_roles(UUID, TEXT[], UUID, TEXT) FROM anon, PUBLIC;'
    );
    // Enforces authenticated Super Admin check
    expect(sql).toContain('IF auth.uid() IS NULL OR NOT public.is_super_admin() THEN');
    // Prevents removing last super_admin
    expect(sql).toContain('LAST_SUPER_ADMIN');
    // Records append-only audit log
    expect(sql).toContain('INSERT INTO public.audit_logs');
    expect(sql).toContain("'ROLE_ASSIGNMENTS_UPDATED'");
    // Consolidates Bagus Hidayatullah canonical email
    expect(sql).toContain('bagus.hidayatullah.040@attibyan.sch.id');
    // Unique indexes & Realtime publication
    expect(sql).toContain('CREATE UNIQUE INDEX IF NOT EXISTS uq_profiles_email_lower');
    expect(sql).toContain('CREATE UNIQUE INDEX IF NOT EXISTS uq_profiles_active_employee');
    expect(sql).toContain('ALTER PUBLICATION supabase_realtime ADD TABLE public.role_assignments');
  });

  it('8. Hard reset (Ctrl+Shift+R) and Logout -> Login cycle preserves Super Admin + Pegawai multi-role without reverting to Pegawai', async () => {
    saveActiveSupabaseConfig(CANONICAL_SUPABASE_PROJECT_URL, SAMPLE_VALID_JWT);

    const liveProfile: Profile = {
      id: 'aaaaaaaa-0095-0000-0000-000000000095',
      auth_user_id: 'a0000000-0000-0000-0000-000000000095',
      institution_id: '11111111-1111-1111-1111-111111111111',
      employee_id: 'bbbbbbbb-0095-0000-0000-000000000095',
      full_name: 'BAGUS HIDAYATULLAH, S.Pd.',
      email: 'bagus.hidayatullah.040@attibyan.sch.id',
      phone: '081200000095',
      avatar_url: null,
      status: 'active',
      preferred_language: 'id',
      preferred_theme: 'system',
      created_at: '2026-10-29T00:00:00.000Z',
      updated_at: '2026-10-29T00:00:00.000Z',
    };

    // Mock Supabase Auth & profile queries where an alias profile in DB only returns ['pegawai']
    // during hard refresh (e.g. before migration 019 or when RLS hides sibling global role)
    vi.spyOn(userManagementService, 'fetchRemoteSupabaseProfiles').mockResolvedValue(
      userManagementService.getUserAccounts()
    );
    vi.spyOn(authService, 'getInstitutions').mockResolvedValue(DEFAULT_INSTITUTIONS);
    vi.spyOn(authService, 'signInWithEmail').mockResolvedValue({
      user: {
        id: liveProfile.auth_user_id,
        email: liveProfile.email,
        user_metadata: {
          full_name: liveProfile.full_name,
          role_code: 'pegawai',
        },
      } as never,
      session: {} as never,
    });
    vi.spyOn(authService, 'getSession').mockResolvedValue({
      user: {
        id: liveProfile.auth_user_id,
        email: liveProfile.email,
        user_metadata: {
          full_name: liveProfile.full_name,
          role_code: 'pegawai',
        },
      } as never,
    } as never);
    vi.spyOn(authService, 'getProfileByAuthId').mockResolvedValue(liveProfile);
    vi.spyOn(authService, 'getRoleAssignments').mockResolvedValue(PEGAWAI_ROLES);
    vi.spyOn(authService, 'logAudit').mockResolvedValue(undefined as never);
    vi.spyOn(authService, 'signOut').mockResolvedValue(undefined as never);

    // Step 1: Login
    await useAuthStore.getState().login('bagus.hidayatullah.040@attibyan.sch.id', 'Attibyan2026');
    const afterLogin = useAuthStore.getState();
    expect(afterLogin.isAuthenticated).toBe(true);
    expect(afterLogin.isDemoSession).toBe(false);
    expect(afterLogin.assignedRoles.map((r) => r.role_code)).toEqual(['super_admin', 'pegawai']);
    expect(afterLogin.activeRoleCode).toBe('super_admin');
    expect(afterLogin.roles.map((r) => r.role_code)).toEqual(['super_admin']);
    expect(afterLogin.primaryDashboard).toBe('super_admin');
    expect(afterLogin.shellKind).toBe('admin');
    expect(useUIStore.getState().activeViewMode).toBe('admin');

    // Step 2: Simulate Hard Reset (Ctrl+Shift+R) where in-memory store resets to unauthenticated
    // and initializeAuth() runs from scratch against the persisted Supabase session
    useAuthStore.setState({
      profile: null,
      roles: [],
      assignedRoles: [],
      activeRoleCode: null,
      primaryDashboard: 'employee',
      shellKind: 'employee',
      isAuthenticated: false,
      isDemoSession: false,
      isLoading: true,
    });
    useUIStore.getState().setActiveViewMode('employee');

    await useAuthStore.getState().initializeAuth();
    const afterHardReset = useAuthStore.getState();
    expect(afterHardReset.isAuthenticated).toBe(true);
    expect(afterHardReset.isDemoSession).toBe(false);
    expect(afterHardReset.assignedRoles.map((r) => r.role_code)).toEqual(['super_admin', 'pegawai']);
    expect(afterHardReset.activeRoleCode).toBe('super_admin');
    expect(afterHardReset.roles.map((r) => r.role_code)).toEqual(['super_admin']);
    expect(afterHardReset.primaryDashboard).toBe('super_admin');
    expect(afterHardReset.shellKind).toBe('admin');
    expect(useUIStore.getState().activeViewMode).toBe('admin');

    // Step 3: Logout and Login again
    await useAuthStore.getState().logout();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);

    await useAuthStore.getState().login('bagus.hidayatullah.040@attibyan.sch.id', 'Attibyan2026');
    const afterRelogin = useAuthStore.getState();
    expect(afterRelogin.isAuthenticated).toBe(true);
    expect(afterRelogin.isDemoSession).toBe(false);
    expect(afterRelogin.assignedRoles.map((r) => r.role_code)).toEqual(['super_admin', 'pegawai']);
    expect(afterRelogin.activeRoleCode).toBe('super_admin');
    expect(afterRelogin.roles.map((r) => r.role_code)).toEqual(['super_admin']);
    expect(afterRelogin.primaryDashboard).toBe('super_admin');
    expect(afterRelogin.shellKind).toBe('admin');
    expect(useUIStore.getState().activeViewMode).toBe('admin');
  });

  it('9. Super Admin configuring multi-role for another account self-heals missing Super Admin role_assignments on FORBIDDEN_SCOPE and succeeds', async () => {
    saveActiveSupabaseConfig(CANONICAL_SUPABASE_PROJECT_URL, SAMPLE_VALID_JWT);

    const fattahProfileId = '68bfcb35-066a-45fb-ac8f-b2f5f2294957';
    const fattahEmail = 'fattah.alisyahputra.harahap.043@attibyan.sch.id';
    const instId = '11111111-1111-1111-1111-111111111111';

    const existingAccounts = userManagementService.getUserAccounts();
    userManagementService.saveUserAccounts([
      ...existingAccounts,
      {
        id: 'usr-fattah-043',
        profile_id: fattahProfileId,
        auth_user_id: 'c0000000-0000-0000-0000-000000000043',
        employee_id: 'bbbbbbbb-0043-0000-0000-000000000043',
        employee_code: 'TYB-IKH-260043',
        full_name: 'FATTAH ALISYAHPUTRA HARAHAP, S.Pd.',
        email: fattahEmail,
        phone: null,
        avatar_url: null,
        institution_id: instId,
        branch_name: 'Ponpes At Tibyan Ikhwan',
        role_code: 'pegawai',
        role_codes: ['pegawai'],
        role_name: 'Pegawai / Guru',
        status: 'active',
        is_placeholder_email: true,
        initial_password: 'Attibyan2026',
        synced_with_supabase: true,
        created_at: '2026-10-29T00:00:00.000Z',
        updated_at: '2026-10-29T00:00:00.000Z',
        last_sign_in_at: null,
      },
    ]);

    // Simulate first RPC call failing with FORBIDDEN_SCOPE (before self-heal) and second succeeding
    const rpcSpy = vi
      .spyOn(supabase, 'rpc')
      .mockResolvedValueOnce({
        data: null,
        error: {
          message:
            'FORBIDDEN_SCOPE: Hanya Super Admin terautentikasi yang berhak mengubah penugasan peran.',
          code: 'P0001',
          details: '',
          hint: '',
        },
      } as never)
      .mockResolvedValueOnce({
        data: {
          success: true,
          profile_id: fattahProfileId,
          assigned_roles: ['admin_hr', 'pegawai'],
        },
        error: null,
      } as never);

    const healSpy = vi
      .spyOn(userManagementService, 'ensureCurrentSuperAdminRoleAssigned')
      .mockResolvedValueOnce(true);

    const result = await userManagementService.setRolesRemote(
      {
        profileId: fattahProfileId,
        email: fattahEmail,
        accountId: 'usr-fattah-043',
      },
      ['pegawai', 'admin_hr'],
      instId,
      'Perubahan peran akun fattah.alisyahputra.harahap.043@attibyan.sch.id'
    );

    expect(healSpy).toHaveBeenCalledTimes(1);
    expect(rpcSpy).toHaveBeenCalledTimes(2);
    expect(result.profileId).toBe(fattahProfileId);
    expect(result.roleCodes).toEqual(['admin_hr', 'pegawai']);

    const updatedFattah = userManagementService
      .getUserAccounts()
      .find((a) => a.id === 'usr-fattah-043');
    expect(updatedFattah?.role_code).toBe('admin_hr');
    expect(updatedFattah?.role_codes).toEqual(['admin_hr', 'pegawai']);
  });
});
