import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  supabase,
  authProvisioningClient,
  CANONICAL_SUPABASE_PROJECT_URL,
  saveActiveSupabaseConfig,
  clearActiveSupabaseConfig,
} from '../lib/supabase';
import {
  userManagementService,
  deduplicateAccounts,
} from '../services/userManagementService';
import { employeeService } from '../modules/employees/employeeService';
import { saveStoredEmployees, getStoredEmployees } from '../modules/employees/initialEmployees';
import { DEMO_USERS } from '../modules/auth/demoUsers';
import {
  canAccessInstitution,
  canAccessEmployeeRecord,
  canAccessModule,
  canMutateRoles,
  isAdminHR,
} from '../modules/auth/scopeResolver';
import { useAuthStore } from '../stores/useAuthStore';
import { useUIStore } from '../stores/useUIStore';
import { AdminEmployeesPage } from '../pages/admin/AdminEmployeesPage';
import type { Employee } from '../types/employee';
import type { Profile, RoleAssignment } from '../types/auth';
import type { BulkUserCandidate, UserAccount } from '../types/userManagement';

const SAMPLE_VALID_JWT =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJpajFiYWV3bWhsYm56Z255dW9lIiwicm9sZSI6ImFub24iLCJpYXQiOjE3MDAwMDAwMDAsImV4cCI6MTk5OTk5OTk5OX0.c2lnbmF0dXJl';

const IKHWAN_ID = '11111111-1111-1111-1111-111111111111';
const AKHWAT_ID = '22222222-2222-2222-2222-222222222222';
const rootDir = path.resolve(__dirname, '../..');

function makeSyntheticEmployee(
  index: number,
  institutionId: string = IKHWAN_ID,
  overrides: Partial<Employee> = {}
): Employee {
  const numStr = String(index).padStart(3, '0');
  const branchTag = institutionId === AKHWAT_ID ? 'AKH' : 'IKH';
  return {
    id: `emp-parity-${branchTag.toLowerCase()}-${numStr}`,
    institution_id: institutionId,
    employee_code: `TYB-SIM-${branchTag}-${numStr}`,
    full_name: `Pegawai Simulasi ${branchTag} ${numStr}`,
    email: `simulasi.${branchTag.toLowerCase()}.${numStr}@attibyan.sch.id`,
    phone: `08129900${numStr}`,
    gender: institutionId === AKHWAT_ID ? 'P' : 'L',
    employment_status: 'permanent',
    joined_date: '2026-01-01',
    active: true,
    created_at: '2026-11-01T00:00:00.000Z',
    updated_at: '2026-11-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeRoleAssignment(
  roleCode: RoleAssignment['role_code'],
  institutionId: string | null = IKHWAN_ID,
  scopeType: RoleAssignment['scope_type'] = 'institution'
): RoleAssignment {
  return {
    id: `ra-test-${roleCode}`,
    profile_id: 'prof-test-actor',
    role_id: `role-${roleCode}`,
    role_code: roleCode,
    role_name: roleCode,
    institution_id: institutionId,
    scope_type: scopeType,
    scope_id: institutionId,
    created_at: '2026-11-01T00:00:00.000Z',
  };
}

describe('Cross-Branch HR & Multi-Device Account Sync Parity Regression', () => {
  beforeEach(() => {
    localStorage.clear();
    clearActiveSupabaseConfig();
    userManagementService.resetRemoteProfilesSyncGuards();
    employeeService.resetSyncGuards();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    localStorage.clear();
    clearActiveSupabaseConfig();
  });

  it('1. Inactive duplicate profile rows carrying employee_id NEVER tombstone or hide active canonical employee accounts', async () => {
    saveActiveSupabaseConfig(CANONICAL_SUPABASE_PROJECT_URL, SAMPLE_VALID_JWT);

    const emp1 = makeSyntheticEmployee(1, IKHWAN_ID);
    const emp2 = makeSyntheticEmployee(2, AKHWAT_ID);
    saveStoredEmployees([emp1, emp2]);

    // Pre-populate poisoned tombstone cache as if created by an older client before Migration 047
    localStorage.setItem(
      'tibyan_deleted_account_tombstones',
      JSON.stringify([
        {
          id: 'dead-stub-001',
          profile_id: 'dead-stub-001',
          email: 'legacy.alias.001@tibyan.sch.id',
          employee_id: emp1.id,
          employee_code: emp1.employee_code,
          deleted_at: '2026-11-16T00:00:00.000Z',
        },
      ])
    );
    localStorage.setItem(
      'tibyan_cloud_config_deleted_account_tombstones',
      JSON.stringify(['legacy.alias.001@tibyan.sch.id', emp1.id, emp1.employee_code.toLowerCase()])
    );

    const serverProfiles = [
      // Active canonical profile for emp1
      {
        id: 'aaaa0001-0000-0000-0000-000000000001',
        auth_user_id: 'b0000001-0000-0000-0000-000000000001',
        employee_id: emp1.id,
        institution_id: IKHWAN_ID,
        full_name: emp1.full_name,
        email: emp1.email,
        phone: emp1.phone,
        avatar_url: null,
        status: 'active',
        created_at: '2026-11-01T00:00:00.000Z',
        updated_at: '2026-11-01T00:00:00.000Z',
        institutions: { name: 'Ponpes At Tibyan Ikhwan' },
        role_assignments: [{ role_id: 'r-peg', roles: { code: 'pegawai', name: 'Pegawai / Guru' } }],
      },
      // Legacy deactivated duplicate stub still carrying the same employee_id
      {
        id: 'dead-stub-001',
        auth_user_id: null,
        employee_id: emp1.id,
        institution_id: IKHWAN_ID,
        full_name: emp1.full_name,
        email: 'legacy.alias.001@tibyan.sch.id',
        phone: null,
        avatar_url: null,
        status: 'inactive',
        created_at: '2026-10-01T00:00:00.000Z',
        updated_at: '2026-10-02T00:00:00.000Z',
        institutions: { name: 'Ponpes At Tibyan Ikhwan' },
        role_assignments: [],
      },
      // Active Akhwat profile whose inactive duplicate stub exists on remote
      {
        id: 'aaaa0002-0000-0000-0000-000000000002',
        auth_user_id: 'b0000002-0000-0000-0000-000000000002',
        employee_id: emp2.id,
        institution_id: AKHWAT_ID,
        full_name: emp2.full_name,
        email: emp2.email,
        phone: emp2.phone,
        avatar_url: null,
        status: 'active',
        created_at: '2026-11-01T00:00:00.000Z',
        updated_at: '2026-11-01T00:00:00.000Z',
        institutions: { name: 'Ponpes At Tibyan Akhwat' },
        role_assignments: [{ role_id: 'r-peg', roles: { code: 'pegawai', name: 'Pegawai / Guru' } }],
      },
      {
        id: 'dead-stub-002',
        auth_user_id: null,
        employee_id: emp2.id,
        institution_id: AKHWAT_ID,
        full_name: emp2.full_name,
        email: 'legacy.alias.002@tibyan.sch.id',
        phone: null,
        avatar_url: null,
        status: 'inactive',
        created_at: '2026-10-01T00:00:00.000Z',
        updated_at: '2026-10-02T00:00:00.000Z',
        institutions: { name: 'Ponpes At Tibyan Akhwat' },
        role_assignments: [],
      },
    ];

    vi.spyOn(supabase, 'from').mockImplementation(((table: string) => {
      if (table === 'profiles') {
        return {
          select: vi.fn().mockResolvedValue({ data: serverProfiles, error: null }),
        } as never;
      }
      return {
        select: vi.fn().mockResolvedValue({ data: [], error: null }),
      } as never;
    }) as never);

    const accounts = await userManagementService.fetchRemoteSupabaseProfiles({ force: true });

    // Both active canonical accounts MUST remain visible with 0 unprovisioned employees
    expect(accounts).toHaveLength(2);
    expect(accounts.map((a) => a.email)).toEqual(expect.arrayContaining([emp1.email, emp2.email]));
    expect(userManagementService.getUnprovisionedEmployees([emp1, emp2], accounts)).toHaveLength(0);

    // Poisoned employee tombstones must have been healed cleanly
    const healedTombstones = userManagementService.getDeletedAccountTombstones();
    expect(healedTombstones.some((t) => t.employee_id === emp1.id || t.employee_id === emp2.id)).toBe(false);
  });

  it('2. DEV DEMO_USERS email aliases in remote Supabase profiles merge identically to Production (zero Desktop +9 phantom drift)', async () => {
    saveActiveSupabaseConfig(CANONICAL_SUPABASE_PROJECT_URL, SAMPLE_VALID_JWT);

    const demoFixture = DEMO_USERS.find((d) => d.roleCode === 'recruiter') || DEMO_USERS[0];
    expect(demoFixture).toBeDefined();

    const syntheticEmp = makeSyntheticEmployee(10, IKHWAN_ID, {
      full_name: 'PEGAWAI SIMULASI MERGE ALIAS',
      email: 'simulasi.merge.010@attibyan.sch.id',
    });
    saveStoredEmployees([syntheticEmp]);

    const serverProfiles = [
      {
        id: 'aaaa0010-0000-0000-0000-000000000010',
        auth_user_id: 'b0000010-0000-0000-0000-000000000010',
        employee_id: syntheticEmp.id,
        institution_id: IKHWAN_ID,
        full_name: syntheticEmp.full_name,
        email: syntheticEmp.email,
        phone: syntheticEmp.phone,
        avatar_url: null,
        status: 'active',
        created_at: '2026-11-01T00:00:00.000Z',
        updated_at: '2026-11-01T00:00:00.000Z',
        institutions: { name: 'Ponpes At Tibyan Ikhwan' },
        role_assignments: [{ role_id: 'r-peg', roles: { code: 'pegawai', name: 'Pegawai / Guru' } }],
      },
      // Remote alias profile using a DEV DEMO_USERS email linked via employee_id
      {
        id: 'aaaa0011-0000-0000-0000-000000000011',
        auth_user_id: null,
        employee_id: syntheticEmp.id,
        institution_id: IKHWAN_ID,
        full_name: syntheticEmp.full_name,
        email: demoFixture.profile.email,
        phone: null,
        avatar_url: null,
        status: 'active',
        created_at: '2026-10-01T00:00:00.000Z',
        updated_at: '2026-10-01T00:00:00.000Z',
        institutions: { name: 'Ponpes At Tibyan Ikhwan' },
        role_assignments: [{ role_id: 'r-rec', roles: { code: 'recruiter', name: 'Admin Rekrutmen' } }],
      },
    ];

    vi.spyOn(supabase, 'from').mockImplementation(((table: string) => {
      if (table === 'profiles') {
        return {
          select: vi.fn().mockResolvedValue({ data: serverProfiles, error: null }),
        } as never;
      }
      return {
        select: vi.fn().mockResolvedValue({ data: [], error: null }),
      } as never;
    }) as never);

    const accounts = await userManagementService.fetchRemoteSupabaseProfiles({ force: true });

    // Even in DEV mode, remote Supabase rows with DEMO_USERS email merge into 1 canonical account
    expect(accounts).toHaveLength(1);
    expect(accounts[0].email).toBe(syntheticEmp.email);
    expect(accounts[0].email_aliases).toContain(demoFixture.profile.email.toLowerCase());
    expect(accounts[0].role_codes).toEqual(expect.arrayContaining(['recruiter', 'pegawai']));

    // Subsequent deduplicateAccounts on cloud-synced data preserves 1 unified row
    const dedupedAfter = deduplicateAccounts(accounts, [syntheticEmp]);
    expect(dedupedAfter).toHaveLength(1);
  });

  it('3. Partial sync_bulk_user_accounts RPC responses only mark confirmed synced_emails and keep failed ones pending_cloud_sync', async () => {
    saveActiveSupabaseConfig(CANONICAL_SUPABASE_PROJECT_URL, SAMPLE_VALID_JWT);

    const empOk = makeSyntheticEmployee(21, IKHWAN_ID);
    const empFail = makeSyntheticEmployee(22, AKHWAT_ID);
    saveStoredEmployees([empOk, empFail]);

    const okAccount: UserAccount = {
      id: 'usr-partial-ok',
      profile_id: 'prof-partial-ok',
      employee_id: empOk.id,
      employee_code: empOk.employee_code,
      full_name: empOk.full_name,
      email: empOk.email!,
      institution_id: IKHWAN_ID,
      branch_name: 'Ponpes At Tibyan Ikhwan',
      role_code: 'pegawai',
      role_codes: ['pegawai'],
      role_name: 'Pegawai / Guru',
      status: 'active',
      is_placeholder_email: false,
      synced_with_supabase: false,
      pending_cloud_sync: true,
      created_at: '2026-11-16T00:00:00.000Z',
      updated_at: '2026-11-16T00:00:00.000Z',
    };
    const failAccount: UserAccount = {
      id: 'usr-partial-fail',
      profile_id: 'prof-partial-fail',
      employee_id: empFail.id,
      employee_code: empFail.employee_code,
      full_name: empFail.full_name,
      email: empFail.email!,
      institution_id: AKHWAT_ID,
      branch_name: 'Ponpes At Tibyan Akhwat',
      role_code: 'pegawai',
      role_codes: ['pegawai'],
      role_name: 'Pegawai / Guru',
      status: 'active',
      is_placeholder_email: false,
      synced_with_supabase: false,
      pending_cloud_sync: true,
      created_at: '2026-11-16T00:00:00.000Z',
      updated_at: '2026-11-16T00:00:00.000Z',
    };

    userManagementService.saveUserAccounts([okAccount, failAccount]);

    vi.spyOn(supabase, 'rpc').mockResolvedValue({
      data: {
        processed: 1,
        skipped_protected: 0,
        synced_emails: [okAccount.email.toLowerCase()],
        protected_emails: [],
        skipped_errors: [{ email: failAccount.email.toLowerCase(), error: 'FORBIDDEN_OR_CONFLICT' }],
        status: 'ok',
      },
      error: null,
      count: null,
      status: 200,
      statusText: 'OK',
    } as never);

    vi.spyOn(supabase, 'from').mockImplementation((() => ({
      select: vi.fn().mockResolvedValue({ data: [], error: null }),
    })) as never);

    const res = await userManagementService.syncPendingLocalAccountsToSupabase();
    expect(res.uploaded).toBe(1);
    expect(res.remainingPending).toBe(1);

    const stored = userManagementService.getUserAccounts();
    const okStored = stored.find((a) => a.email === okAccount.email);
    const failStored = stored.find((a) => a.email === failAccount.email);

    expect(okStored?.synced_with_supabase).toBe(true);
    expect(okStored?.pending_cloud_sync).toBe(false);
    expect(failStored?.synced_with_supabase).toBe(false);
    expect(failStored?.pending_cloud_sync).toBe(true);

    // Also test bulkCreateUserAccounts rejecting false full-chunk mark when synced_emails omits failed row
    userManagementService.saveUserAccounts([]);
    vi.spyOn(supabase.auth, 'getSession').mockResolvedValue({
      data: {
        session: {
          user: { id: 'uid-admin-hr', email: 'hr.test@attibyan.sch.id' },
        } as never,
      },
      error: null,
    });
    vi.spyOn(authProvisioningClient.auth, 'signUp').mockResolvedValue({
      data: { user: null, session: null },
      error: { message: '429 rate limit', status: 429 } as never,
    });

    const bulkCandidates: BulkUserCandidate[] = [
      {
        employee_id: empOk.id,
        employee_code: empOk.employee_code,
        full_name: empOk.full_name,
        suggested_email: empOk.email!,
        suggested_password: userManagementService.getBootstrapPassword(),
        suggested_role: 'pegawai',
        institution_id: IKHWAN_ID,
        branch_name: 'Ponpes At Tibyan Ikhwan',
        unit_name: 'MA',
        has_existing_account: false,
        validation_status: 'valid',
        selected: true,
      },
      {
        employee_id: empFail.id,
        employee_code: empFail.employee_code,
        full_name: empFail.full_name,
        suggested_email: empFail.email!,
        suggested_password: userManagementService.getBootstrapPassword(),
        suggested_role: 'pegawai',
        institution_id: AKHWAT_ID,
        branch_name: 'Ponpes At Tibyan Akhwat',
        unit_name: 'MTs',
        has_existing_account: false,
        validation_status: 'valid',
        selected: true,
      },
    ];

    const bulkRes = await userManagementService.bulkCreateUserAccounts(bulkCandidates);
    expect(bulkRes.syncedCount).toBe(1);
    expect(bulkRes.failedSyncCount).toBe(1);
  });

  it('4. Admin HR & Super Admin have cross-branch Ikhwan/Akhwat visibility Parity in AdminEmployeesPage while non-privileged boundaries stay enforced', () => {
    const empIkh = makeSyntheticEmployee(31, IKHWAN_ID);
    const empAkh = makeSyntheticEmployee(32, AKHWAT_ID);
    saveStoredEmployees([empIkh, empAkh]);

    const hrRole = makeRoleAssignment('admin_hr', IKHWAN_ID, 'institution');
    const hrProfile: Profile = {
      id: 'prof-hr-test',
      auth_user_id: 'auth-hr-test',
      email: 'hr.simulasi@attibyan.sch.id',
      full_name: 'Admin HR Simulasi',
      status: 'active',
      preferred_language: 'id',
      preferred_theme: 'light',
      institution_id: IKHWAN_ID,
      created_at: '2026-11-01T00:00:00.000Z',
      updated_at: '2026-11-01T00:00:00.000Z',
    };

    expect(isAdminHR([hrRole], AKHWAT_ID)).toBe(true);
    expect(canAccessInstitution([hrRole], IKHWAN_ID, AKHWAT_ID)).toBe(true);
    expect(canAccessModule([hrRole], 'employees', AKHWAT_ID)).toBe(true);
    expect(canAccessModule([hrRole], 'user_management', AKHWAT_ID)).toBe(true);
    expect(
      canAccessEmployeeRecord(hrProfile, [hrRole], {
        profileId: 'prof-akh-other',
        institutionId: AKHWAT_ID,
      })
    ).toBe(true);

    // Strictly preserved boundaries: Admin HR cannot access tenant_config or mutate roles directly
    expect(canAccessModule([hrRole], 'tenant_config')).toBe(false);
    expect(canAccessModule([hrRole], 'portal_jumper')).toBe(false);
    expect(canMutateRoles([hrRole])).toBe(false);

    useUIStore.setState({ locale: 'id', theme: 'light', activeViewMode: 'admin' });
    useAuthStore.setState({
      profile: hrProfile,
      roles: [hrRole],
      assignedRoles: [hrRole],
      activeInstitution: {
        id: IKHWAN_ID,
        name: 'Ponpes At Tibyan Ikhwan',
        slug: 'ponpes-at-tibyan-ikhwan',
        branch_type: 'ikhwan',
        active: true,
        created_at: '2026-11-01T00:00:00.000Z',
        updated_at: '2026-11-01T00:00:00.000Z',
      },
      isAuthenticated: true,
      isDemoSession: false,
    });

    render(
      <MemoryRouter>
        <AdminEmployeesPage />
      </MemoryRouter>
    );

    // Both Ikhwan and Akhwat employees must be rendered for Admin HR (identical to Super Admin)
    expect(getStoredEmployees()).toHaveLength(2);
    expect(screen.getAllByText(empIkh.full_name).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(empAkh.full_name).length).toBeGreaterThanOrEqual(1);
  });

  it('5. Migration 047 SQL satisfies security hardening guarantees (no USING true, no anon EXECUTE, privilege boundary preserved)', () => {
    const sql047 = fs.readFileSync(
      path.join(rootDir, 'supabase/migrations/047_unify_hr_cross_branch_and_account_sync_parity.sql'),
      'utf-8'
    );
    const stripped = sql047.replace(/--.*$/gm, '');

    expect(stripped).not.toMatch(/USING\s*\(\s*true\s*\)/i);
    expect(stripped).not.toMatch(/WITH\s+CHECK\s*\(\s*true\s*\)/i);

    expect(sql047).toContain("WHERE status = 'inactive'");
    expect(sql047).toContain('SET employee_id = NULL');
    expect(sql047).toContain('deleted_account_tombstones');
    expect(sql047).toContain("'synced_emails'");
    expect(sql047).toContain("'protected_emails'");
    expect(sql047).toContain("r.code IN ('super_admin', 'pembina_yayasan')");
    expect(sql047).toContain("app.provisioning_role_rpc");
    expect(sql047).toContain('REVOKE ALL ON FUNCTION public.sync_bulk_user_accounts(JSONB) FROM PUBLIC, anon;');
    expect(sql047).toContain('GRANT EXECUTE ON FUNCTION public.sync_bulk_user_accounts(JSONB) TO authenticated, service_role;');
    expect(sql047).toContain('REVOKE ALL ON FUNCTION public.upsert_provisioned_profile(UUID, TEXT, TEXT, TEXT, TEXT, UUID, UUID) FROM PUBLIC, anon;');
  });
});
