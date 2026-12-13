import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  userManagementService,
  DEFAULT_EMAIL_CONFIG,
  extractEmployeeSequenceKey,
} from '../services/userManagementService';
import {
  supabase,
  authProvisioningClient,
  CANONICAL_SUPABASE_PROJECT_URL,
  saveActiveSupabaseConfig,
  clearActiveSupabaseConfig,
} from '../lib/supabase';
import type { Employee } from '../types/employee';
import type { UserAccount, BulkUserCandidate } from '../types/userManagement';

const SAMPLE_VALID_JWT =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJpajFiYWV3bWhsYm56Z255dW9lIiwicm9sZSI6ImFub24iLCJpYXQiOjE3MDAwMDAwMDAsImV4cCI6MTk5OTk5OTk5OX0.c2lnbmF0dXJl';

const rootDir = path.resolve(__dirname, '../..');

function makeSyntheticEmployee(overrides: Partial<Employee> = {}): Employee {
  return {
    id: 'emp-095',
    institution_id: '11111111-1111-1111-1111-111111111111',
    employee_code: 'TYB-SIM-095',
    full_name: 'Pendidik Simulasi Uji',
    email: 'pendidik.simulasi.095@attibyan.sch.id',
    phone: '081200000095',
    active: true,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    primary_assignment: {
      position: { id: 'pos-guru', name: 'Guru', code: 'GRU', institution_id: '11111111-1111-1111-1111-111111111111', level: 5 },
      division: { id: 'div-edu', name: 'Pendidikan', code: 'EDU', institution_id: '11111111-1111-1111-1111-111111111111' },
      unit: { id: 'unit-ma', name: 'MA', code: 'MA', institution_id: '11111111-1111-1111-1111-111111111111', division_id: 'div-edu' },
    },
    ...overrides,
  } as Employee;
}

function makeSyntheticAccount(overrides: Partial<UserAccount> = {}): UserAccount {
  return {
    id: 'usr-sim-095',
    profile_id: 'aaaa0095-0000-0000-0000-000000000095',
    auth_user_id: 'a0000095-0000-0000-0000-000000000095',
    employee_id: 'bbbbbbbb-0095-0000-0000-00000000005f',
    employee_code: 'TYB-SIM-095',
    full_name: 'Pendidik Simulasi Uji',
    email: 'pendidik.simulasi.095@attibyan.sch.id',
    phone: '081200000095',
    avatar_url: null,
    institution_id: '11111111-1111-1111-1111-111111111111',
    branch_name: 'Ponpes At Tibyan Ikhwan',
    role_code: 'super_admin',
    role_codes: ['super_admin', 'pegawai'],
    role_name: 'Super Admin, Pegawai / Guru',
    status: 'active',
    is_placeholder_email: false,
    initial_password: '',
    synced_with_supabase: true,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    last_sign_in_at: null,
    ...overrides,
  };
}

describe('Super Admin Recovery & Non-Destructive Bulk Sync Safety', () => {
  beforeEach(() => {
    localStorage.clear();
    clearActiveSupabaseConfig();
    userManagementService.resetRemoteProfilesSyncGuards();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    clearActiveSupabaseConfig();
  });

  describe('1. Canonical Employee & Account Matching Across UUID Aliases & Emails', () => {
    it('extracts matching 4-digit sequence keys across emp-XXX and bbbbbbbb-XXXX hex/decimal UUIDs', () => {
      expect(extractEmployeeSequenceKey('emp-095')).toBe('0095');
      expect(extractEmployeeSequenceKey('bbbbbbbb-0095-0000-0000-00000000005f')).toBe('0095');
      expect(extractEmployeeSequenceKey('bbbbbbbb-0095-0000-0000-000000000095')).toBe('0095');
    });

    it('never marks an already-linked employee as unprovisioned when matched by UUID hex alias, email, or employee_code', () => {
      const empByUuidAlias = makeSyntheticEmployee({
        id: 'emp-095',
        employee_code: 'TYB-SIM-095',
        email: 'pendidik.simulasi.095@attibyan.sch.id',
      });
      const empMatchedByNullIdEmail = makeSyntheticEmployee({
        id: 'emp-096',
        employee_code: 'TYB-SIM-096',
        full_name: 'Pegawai Simulasi Email',
        email: 'pegawai.email.096@attibyan.sch.id',
      });
      const genuinelyUnprovisioned = makeSyntheticEmployee({
        id: 'emp-097',
        employee_code: 'TYB-SIM-097',
        full_name: 'Pegawai Baru Belum Ada Akun',
        email: 'pegawai.baru.097@attibyan.sch.id',
      });

      const accounts: UserAccount[] = [
        // Linked via bbbbbbbb-0095-...005f while synced_with_supabase is temporarily false
        makeSyntheticAccount({
          employee_id: 'bbbbbbbb-0095-0000-0000-00000000005f',
          synced_with_supabase: false,
        }),
        // Account with employee_id: null matching via email
        makeSyntheticAccount({
          id: 'usr-sim-096',
          profile_id: 'aaaa0096-0000-0000-0000-000000000096',
          auth_user_id: 'a0000096-0000-0000-0000-000000000096',
          employee_id: null,
          employee_code: null,
          full_name: 'Pegawai Simulasi Email',
          email: 'pegawai.email.096@attibyan.sch.id',
          role_code: 'pegawai',
          role_codes: ['pegawai'],
        }),
      ];

      const employees = [empByUuidAlias, empMatchedByNullIdEmail, genuinelyUnprovisioned];
      const candidates = userManagementService.generateBulkCandidates(
        employees,
        accounts,
        DEFAULT_EMAIL_CONFIG
      );

      expect(candidates.find((c) => c.employee_id === 'emp-095')?.has_existing_account).toBe(true);
      expect(candidates.find((c) => c.employee_id === 'emp-095')?.selected).toBe(false);

      expect(candidates.find((c) => c.employee_id === 'emp-096')?.has_existing_account).toBe(true);
      expect(candidates.find((c) => c.employee_id === 'emp-096')?.selected).toBe(false);

      expect(candidates.find((c) => c.employee_id === 'emp-097')?.has_existing_account).toBe(false);
      expect(candidates.find((c) => c.employee_id === 'emp-097')?.selected).toBe(true);

      const unprovisioned = userManagementService.getUnprovisionedEmployees(employees, accounts);
      expect(unprovisioned.map((e) => e.id)).toEqual(['emp-097']);
    });

    it('bulkCreateUserAccounts skips creating duplicate pegawai accounts even if passed stale selected candidates', async () => {
      const existingAdmin = makeSyntheticAccount({
        id: 'usr-sim-admin',
        employee_id: 'emp-001',
        employee_code: 'TYB-IKH-260001',
        full_name: 'SUHENDRI',
        email: 'admin.unik.001@attibyan.sch.id',
        role_code: 'super_admin',
        role_codes: ['super_admin', 'pegawai'],
      });
      userManagementService.saveUserAccounts([existingAdmin]);

      const staleDuplicateCandidate: BulkUserCandidate = {
        employee_id: 'emp-001',
        employee_code: 'TYB-IKH-260001',
        full_name: 'SUHENDRI',
        nik: '1234',
        phone: '0812',
        institution_id: '11111111-1111-1111-1111-111111111111',
        branch_name: 'Ponpes At Tibyan Ikhwan',
        suggested_email: 'tyb.ikh.260001@tibyan.sch.id',
        suggested_role: 'pegawai',
        suggested_password: 'TestPassword123',
        has_existing_account: false,
        selected: true,
        validation_status: 'valid',
        validation_message: 'Siap digenerate',
      };

      const { createdCount, newAccounts } = await userManagementService.bulkCreateUserAccounts([
        staleDuplicateCandidate,
      ]);
      expect(createdCount).toBe(0);
      expect(newAccounts).toHaveLength(0);
    });
  });

  describe('2. Non-Destructive Sync Never Deletes Super Admin Roles or Overwrites Existing Auth Users', () => {
    it('syncAccountToSupabase merges remote super_admin roles even if local cache had only pegawai and never calls role_assignments.delete() or signUp()', async () => {
      saveActiveSupabaseConfig(CANONICAL_SUPABASE_PROJECT_URL, SAMPLE_VALID_JWT);

      const remoteProfileId = 'aaaa0099-0000-0000-0000-000000000099';
      const remoteAuthId = 'a0000099-0000-0000-0000-000000000099';
      const remoteEmpId = 'bbbbbbbb-0099-0000-0000-000000000099';

      const signUpSpy = vi.spyOn(authProvisioningClient.auth, 'signUp');
      const deleteRoleAssignmentsSpy = vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ data: null, error: null }),
        }),
      });
      const updateProfilesSpy = vi.fn().mockReturnValue({
        eq: vi.fn().mockResolvedValue({ data: null, error: null }),
      });

      vi.spyOn(supabase.auth, 'getUser').mockResolvedValue({
        data: {
          user: { id: remoteAuthId, email: 'super.simulasi@attibyan.sch.id' } as never,
        },
        error: null,
      });

      vi.spyOn(supabase, 'from').mockImplementation(((table: string) => {
        if (table === 'profiles') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: {
                    id: remoteProfileId,
                    auth_user_id: remoteAuthId,
                    employee_id: remoteEmpId,
                    full_name: 'Nama Kanonik Super Admin',
                    email: 'super.simulasi@attibyan.sch.id',
                    phone: '0812999999',
                    institution_id: '11111111-1111-1111-1111-111111111111',
                    status: 'active',
                  },
                  error: null,
                }),
              }),
              ilike: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
              }),
            }),
            update: updateProfilesSpy,
          } as never;
        }
        if (table === 'role_assignments') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({
                data: [
                  { role_id: 'role-super', roles: { code: 'super_admin' } },
                  { role_id: 'role-pegawai', roles: { code: 'pegawai' } },
                ],
                error: null,
              }),
            }),
            delete: deleteRoleAssignmentsSpy,
          } as never;
        }
        if (table === 'employees') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: {
                    id: remoteEmpId,
                    email: 'super.simulasi@attibyan.sch.id',
                    active: true,
                  },
                  error: null,
                }),
              }),
            }),
            update: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({ data: null, error: null }),
            }),
          } as never;
        }
        return {} as never;
      }) as never);

      const rpcSpy = vi.spyOn(supabase, 'rpc').mockResolvedValue({
        data: { success: true },
        error: null,
      } as never);

      // Simulate stale local browser account object that lost 'super_admin' in UI cache
      const staleLocalAccount = makeSyntheticAccount({
        profile_id: remoteProfileId,
        auth_user_id: remoteAuthId,
        employee_id: remoteEmpId,
        email: 'super.simulasi@attibyan.sch.id',
        full_name: 'Nama Lama Stale',
        role_code: 'pegawai',
        role_codes: ['pegawai'],
        role_name: 'Pegawai / Guru',
      });

      const res = await userManagementService.syncAccountToSupabase(staleLocalAccount);
      expect(res.success).toBe(true);
      expect(signUpSpy).not.toHaveBeenCalled();
      expect(updateProfilesSpy).not.toHaveBeenCalled();
      expect(deleteRoleAssignmentsSpy).not.toHaveBeenCalled();
      expect(rpcSpy).not.toHaveBeenCalled();
    });

    it('never calls role_assignments.delete() even when remote role lookup fails and RPC fails in fallback 4b', async () => {
      saveActiveSupabaseConfig(CANONICAL_SUPABASE_PROJECT_URL, SAMPLE_VALID_JWT);

      const remoteProfileId = 'aaaa0098-0000-0000-0000-000000000098';
      const remoteAuthId = 'a0000098-0000-0000-0000-000000000098';
      const deleteSpy = vi.fn();
      const insertSpy = vi.fn().mockResolvedValue({ data: null, error: null });

      vi.spyOn(supabase.auth, 'getUser').mockResolvedValue({
        data: { user: { id: remoteAuthId, email: 'target.simulasi@attibyan.sch.id' } as never },
        error: null,
      });

      vi.spyOn(supabase, 'from').mockImplementation(((table: string) => {
        if (table === 'profiles') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: {
                    id: remoteProfileId,
                    auth_user_id: remoteAuthId,
                    employee_id: null,
                    full_name: 'Target Simulasi',
                    email: 'target.simulasi@attibyan.sch.id',
                    phone: null,
                    institution_id: '11111111-1111-1111-1111-111111111111',
                    status: 'active',
                  },
                  error: null,
                }),
              }),
            }),
            update: vi.fn().mockReturnValue({ eq: vi.fn().mockResolvedValue({ data: null, error: null }) }),
          } as never;
        }
        if (table === 'role_assignments') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({
                data: null,
                error: { message: 'temporary read timeout' },
              }),
            }),
            insert: insertSpy,
            delete: deleteSpy,
          } as never;
        }
        if (table === 'roles') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { id: 'role-pegawai-uuid' },
                  error: null,
                }),
              }),
            }),
          } as never;
        }
        return {} as never;
      }) as never);

      const rpcSpy = vi.spyOn(supabase, 'rpc').mockRejectedValue(new Error('RPC blocked'));

      const acc = makeSyntheticAccount({
        profile_id: remoteProfileId,
        auth_user_id: remoteAuthId,
        employee_id: null,
        employee_code: null,
        email: 'target.simulasi@attibyan.sch.id',
        role_code: 'pegawai',
        role_codes: ['pegawai'],
      });

      const res = await userManagementService.syncAccountToSupabase(acc);
      expect(res.success).toBe(true);
      // Must NOT execute replacing set_profile_roles RPC when role read on existing profile failed
      expect(rpcSpy).not.toHaveBeenCalled();
      // Must NEVER execute delete on role_assignments
      expect(deleteSpy).not.toHaveBeenCalled();
    });

    it('skips placeholder bulk account cleanly when employee_id already owns a canonical @attibyan.sch.id profile', async () => {
      saveActiveSupabaseConfig(CANONICAL_SUPABASE_PROJECT_URL, SAMPLE_VALID_JWT);

      const existingSuperProfileId = 'aaaa0095-0000-0000-0000-000000000095';
      const existingEmpUuid = 'bbbbbbbb-0095-0000-0000-000000000095';
      const signUpSpy = vi.spyOn(authProvisioningClient.auth, 'signUp');
      const updateProfileSpy = vi.fn();

      vi.spyOn(supabase, 'from').mockImplementation(((table: string) => {
        if (table === 'profiles') {
          return {
            select: vi.fn().mockImplementation((cols: string) => {
              void cols;
              return {
                ilike: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
                }),
                eq: vi.fn().mockReturnValue({
                  order: vi.fn().mockReturnValue({
                    limit: vi.fn().mockReturnValue({
                      maybeSingle: vi.fn().mockResolvedValue({
                        data: {
                          id: existingSuperProfileId,
                          auth_user_id: 'a0000095-0000-0000-0000-000000000095',
                          employee_id: existingEmpUuid,
                          full_name: 'Admin Kanonik',
                          email: 'admin.kanonik@attibyan.sch.id',
                          phone: null,
                          institution_id: '11111111-1111-1111-1111-111111111111',
                          status: 'active',
                        },
                        error: null,
                      }),
                    }),
                  }),
                }),
              };
            }),
            update: updateProfileSpy,
          } as never;
        }
        return {} as never;
      }) as never);

      const conflictingPlaceholder = makeSyntheticAccount({
        id: 'usr-bulk-dup',
        profile_id: 'prof-bulk-dup',
        auth_user_id: 'auth-bulk-dup',
        employee_id: existingEmpUuid,
        email: 'tyb.sim.095@tibyan.sch.id',
        role_code: 'pegawai',
        role_codes: ['pegawai'],
        is_placeholder_email: true,
        initial_password: 'TempPassword123',
        synced_with_supabase: false,
      });

      const res = await userManagementService.syncAccountToSupabase(conflictingPlaceholder);
      expect(res.success).toBe(true);
      expect(res.skipped).toBe(true);
      expect(res.profileId).toBe(existingSuperProfileId);
      expect(signUpSpy).not.toHaveBeenCalled();
      expect(updateProfileSpy).not.toHaveBeenCalled();
    });
  });

  describe('3. Migration 045 SQL Security & Super Admin Recovery Guarantees', () => {
    const sql045 = fs.readFileSync(
      path.join(rootDir, 'supabase/migrations/045_super_admin_recovery_and_bulk_sync_safety.sql'),
      'utf-8'
    );

    it('restores LAST_SUPER_ADMIN guard in check_privilege_escalation and profile disable trigger', () => {
      expect(sql045).toContain('CREATE OR REPLACE FUNCTION public.check_privilege_escalation()');
      expect(sql045).toContain('LAST_SUPER_ADMIN');
      expect(sql045).toContain("IF TG_OP = 'DELETE' THEN");
      expect(sql045).toContain("IF TG_OP = 'UPDATE'");
      expect(sql045).toContain('trg_prevent_last_super_admin_profile_disable');
      expect(sql045).toContain('public.is_service_or_postgres_context()');
      expect(sql045).toContain('public.is_super_admin()');
    });

    it('recovers bagus.hidayatullah.040@attibyan.sch.id with super_admin + pegawai without altering password', () => {
      expect(sql045).toContain('bagus.hidayatullah.040@attibyan.sch.id');
      expect(sql045).toContain('TYB-IKH-260040');
      expect(sql045).toContain("'super_admin'");
      expect(sql045).toContain("'pegawai'");
      expect(sql045).toContain('SUPER_ADMIN_RECOVERY');
      expect(sql045).not.toMatch(/encrypted_password\s*=/i);
    });

    it('hardens upsert_provisioned_profile & sync_bulk_user_accounts and contains no permissive RLS', () => {
      expect(sql045).toContain('CREATE OR REPLACE FUNCTION public.upsert_provisioned_profile');
      expect(sql045).toContain('CREATE OR REPLACE FUNCTION public.sync_bulk_user_accounts');
      expect(sql045).toContain('skipped_protected');
      expect(sql045).toContain('REVOKE ALL ON FUNCTION public.upsert_provisioned_profile');
      expect(sql045).toContain('REVOKE ALL ON FUNCTION public.sync_bulk_user_accounts');

      const sqlStatements = sql045.replace(/--.*$/gm, '');
      expect(sqlStatements).not.toMatch(/USING\s*\(\s*true\s*\)/i);
      expect(sqlStatements).not.toMatch(/WITH\s+CHECK\s*\(\s*true\s*\)/i);
    });
  });

  describe('4. Static Regression Checks on User Management Service & AdminUsersPage', () => {
    it('ensures syncAccountToSupabase never deletes from role_assignments and AdminUsersPage uses unified unprovisioned matching', () => {
      const serviceSrc = fs.readFileSync(
        path.join(rootDir, 'src/services/userManagementService.ts'),
        'utf-8'
      );
      const syncFnStart = serviceSrc.indexOf('async syncAccountToSupabase(');
      const syncFnEnd = serviceSrc.indexOf('async syncAllAccountsToSupabase(', syncFnStart);
      const syncFnBody = serviceSrc.slice(syncFnStart, syncFnEnd);
      expect(syncFnBody).not.toContain(".from('role_assignments')\n                  .delete()");
      expect(syncFnBody).not.toContain(".from('role_assignments').delete()");

      const adminPageSrc = fs.readFileSync(
        path.join(rootDir, 'src/pages/admin/AdminUsersPage.tsx'),
        'utf-8'
      );
      expect(adminPageSrc).toContain('fetchRemoteSupabaseProfiles({ force: true })');
      expect(adminPageSrc).toContain('getUnprovisionedEmployees(');
      expect(adminPageSrc).toContain('useAuthStore.getState().refreshRoles()');
    });
  });
});
