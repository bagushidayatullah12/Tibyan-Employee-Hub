import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, waitFor, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  supabase,
  authProvisioningClient,
  CANONICAL_SUPABASE_PROJECT_URL,
  saveActiveSupabaseConfig,
  clearActiveSupabaseConfig,
} from '../lib/supabase';
import { userManagementService } from '../services/userManagementService';
import { cloudSyncService } from '../services/cloudSyncService';
import { employeeService } from '../modules/employees/employeeService';
import { saveStoredEmployees } from '../modules/employees/initialEmployees';
import { useAuthStore } from '../stores/useAuthStore';
import { useUIStore } from '../stores/useUIStore';
import { AdminUsersPage } from '../pages/admin/AdminUsersPage';
import type { Employee } from '../types/employee';
import type { UserAccount, BulkUserCandidate } from '../types/userManagement';

const SAMPLE_VALID_JWT =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJpajFiYWV3bWhsYm56Z255dW9lIiwicm9sZSI6ImFub24iLCJpYXQiOjE3MDAwMDAwMDAsImV4cCI6MTk5OTk5OTk5OX0.c2lnbmF0dXJl';

const INST_IKHWAN = '11111111-1111-1111-1111-111111111111';

function makeEmployee(index: number): Employee {
  const numStr = String(index).padStart(3, '0');
  return {
    id: `emp-sync-${numStr}`,
    institution_id: INST_IKHWAN,
    employee_code: `TYB-TST-${numStr}`,
    full_name: `Pegawai Uji ${numStr}`,
    email: `pegawai.uji.${numStr}@attibyan.sch.id`,
    phone: `08120000${numStr}`,
    active: true,
    gender: 'L',
    employment_status: 'permanent',
    joined_date: '2026-01-01',
    created_at: '2026-11-01T00:00:00.000Z',
    updated_at: '2026-11-01T00:00:00.000Z',
    primary_assignment: {
      position: { id: 'pos-1', name: 'Guru', code: 'GRU', institution_id: INST_IKHWAN, level: 5 },
      division: { id: 'div-1', name: 'Pendidikan', code: 'EDU', institution_id: INST_IKHWAN },
      unit: {
        id: 'unit-1',
        name: 'MA',
        code: 'MA',
        institution_id: INST_IKHWAN,
        division_id: 'div-1',
      },
    },
  } as unknown as Employee;
}

function makeBulkCandidate(index: number): BulkUserCandidate {
  const numStr = String(index).padStart(3, '0');
  return {
    employee_id: `emp-sync-${numStr}`,
    employee_code: `TYB-TST-${numStr}`,
    full_name: `Pegawai Uji ${numStr}`,
    phone: `08120000${numStr}`,
    institution_id: INST_IKHWAN,
    branch_name: 'Ponpes At Tibyan Ikhwan',
    suggested_email: `pegawai.uji.${numStr}@attibyan.sch.id`,
    suggested_role: 'pegawai',
    suggested_password: 'Attibyan2026',
    has_existing_account: false,
    selected: true,
    validation_status: 'valid',
    validation_message: 'Siap dibuatkan akun',
  };
}

function buildRemoteProfileRow(
  id: string,
  email: string,
  fullName: string,
  employeeId: string | null = null,
  roleCode = 'pegawai'
) {
  return {
    id,
    auth_user_id: null,
    employee_id: employeeId,
    institution_id: INST_IKHWAN,
    full_name: fullName,
    email,
    phone: null,
    avatar_url: null,
    status: 'active',
    created_at: '2026-11-01T00:00:00.000Z',
    updated_at: '2026-11-01T00:00:00.000Z',
    institutions: { name: 'Ponpes At Tibyan Ikhwan' },
    role_assignments: [{ role_id: `role-${roleCode}`, roles: { code: roleCode } }],
  };
}

describe('Cross-Device Desktop <-> Android APK Account Synchronization Parity', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    clearActiveSupabaseConfig();
    userManagementService.resetRemoteProfilesSyncGuards();
    cloudSyncService.resetWriteGuards();
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: true,
      writable: true,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    clearActiveSupabaseConfig();
  });

  it('syncAccountToSupabase never returns fake success=true when profiles.insert & RPC both fail, and recovers via sync_bulk_user_accounts RPC on RLS/rate-limit', async () => {
    saveActiveSupabaseConfig(CANONICAL_SUPABASE_PROJECT_URL, SAMPLE_VALID_JWT);

    // Rate-limit auth.signUp
    vi.spyOn(authProvisioningClient.auth, 'signUp').mockResolvedValue({
      data: { user: null, session: null },
      error: { message: 'For security purposes, over_email_send_rate_limit', status: 429 } as never,
    });

    const targetEmail = 'uji.rpc.fallback@attibyan.sch.id';
    const createdUuid = 'aaaa1234-0000-0000-0000-000000000001';
    let rpcSucceeded = false;

    vi.spyOn(supabase, 'from').mockImplementation(((table: string) => {
      if (table === 'profiles') {
        return {
          select: vi.fn().mockImplementation((cols: string) => {
            void cols;
            return {
              ilike: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: rpcSucceeded
                    ? { id: createdUuid, auth_user_id: null, employee_id: null, email: targetEmail }
                    : null,
                  error: null,
                }),
              }),
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
                order: vi.fn().mockReturnValue({
                  limit: vi.fn().mockReturnValue({
                    maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
                  }),
                }),
              }),
            };
          }),
          insert: vi.fn().mockReturnValue({
            select: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: null,
                error: { message: 'new row violates row-level security policy', status: 403 },
              }),
            }),
          }),
          update: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({ data: null, error: null }),
          }),
        } as never;
      }
      if (table === 'role_assignments') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({
              data: [{ role_id: 'r-pegawai', roles: { code: 'pegawai' } }],
              error: null,
            }),
          }),
          insert: vi.fn().mockResolvedValue({ data: null, error: null }),
        } as never;
      }
      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
          }),
        }),
      } as never;
    }) as never);

    // 1. Both insert & RPC fail -> MUST return success=false & hadRemoteError=true
    const rpcSpy = vi.spyOn(supabase, 'rpc').mockResolvedValueOnce({
      data: null,
      error: { message: 'RPC timeout' },
      count: null,
      status: 500,
      statusText: 'Internal Server Error',
    } as never);

    const sampleAcc: UserAccount = {
      id: 'usr-local-test-1',
      profile_id: 'prof-local-test-1',
      full_name: 'Uji Fallback Rpc',
      email: targetEmail,
      institution_id: INST_IKHWAN,
      branch_name: 'Ponpes At Tibyan Ikhwan',
      role_code: 'pegawai',
      role_codes: ['pegawai'],
      role_name: 'Pegawai / Guru',
      status: 'active',
      is_placeholder_email: false,
      synced_with_supabase: false,
      created_at: '2026-11-16T00:00:00.000Z',
      updated_at: '2026-11-16T00:00:00.000Z',
    };

    const failRes = await userManagementService.syncAccountToSupabase(sampleAcc, 'Attibyan2026');
    expect(failRes.success).toBe(false);
    expect(failRes.hadRemoteError).toBe(true);
    expect(failRes.profileId).toBeUndefined();

    // 2. RPC succeeds even when auth.signUp rate-limited & direct insert hit RLS -> recovers real profile UUID
    rpcSpy.mockImplementation((async (fnName: string) => {
      if (fnName === 'sync_bulk_user_accounts') {
        rpcSucceeded = true;
        return {
          data: { processed: 1, skipped_protected: 0, status: 'ok' },
          error: null,
        };
      }
      return { data: { success: true }, error: null };
    }) as never);

    const recoveredRes = await userManagementService.syncAccountToSupabase(sampleAcc, 'Attibyan2026');
    expect(recoveredRes.success).toBe(true);
    expect(recoveredRes.profileId).toBe(createdUuid);
    expect(rpcSpy).toHaveBeenCalledWith(
      'sync_bulk_user_accounts',
      expect.objectContaining({
        p_accounts: [
          expect.objectContaining({
            email: targetEmail,
            full_name: 'Uji Fallback Rpc',
            role_code: 'pegawai',
          }),
        ],
      })
    );
  });

  it('bulkCreateUserAccounts persists all 6 accounts atomically via sync_bulk_user_accounts RPC even when auth.signUp hits 429 rate limits and syncs authoritative UUIDs', async () => {
    saveActiveSupabaseConfig(CANONICAL_SUPABASE_PROJECT_URL, SAMPLE_VALID_JWT);

    const employees = [1, 2, 3, 4, 5, 6].map((i) => makeEmployee(i));
    saveStoredEmployees(employees);
    userManagementService.saveUserAccounts([]);

    const candidates = [1, 2, 3, 4, 5, 6].map((i) => makeBulkCandidate(i));
    const serverRows: ReturnType<typeof buildRemoteProfileRow>[] = [];

    const batchRemoveTombstoneSpy = vi
      .spyOn(cloudSyncService, 'removeDeletedAccountTombstones')
      .mockResolvedValue(undefined);

    vi.spyOn(authProvisioningClient.auth, 'signUp').mockResolvedValue({
      data: { user: null, session: null },
      error: { message: 'Email rate limit exceeded (429)', status: 429 } as never,
    });

    const rpcSpy = vi
      .spyOn(supabase, 'rpc')
      .mockImplementation((async (fnName: string, params?: Record<string, unknown>) => {
        if (fnName === 'sync_bulk_user_accounts') {
          const items = (params?.p_accounts as Array<{ email: string; full_name: string }>) || [];
          items.forEach((item, idx) => {
            serverRows.push(
              buildRemoteProfileRow(
                `aaaa0000-0000-0000-0000-00000000000${idx + 1}`,
                item.email,
                item.full_name,
                `bbbbbbbb-000${idx + 1}-0000-0000-0000-00000000000${idx + 1}`
              )
            );
          });
          return {
            data: { processed: items.length, skipped_protected: 0, status: 'ok' },
            error: null,
          };
        }
        return { data: { success: true }, error: null };
      }) as never);

    vi.spyOn(supabase, 'from').mockImplementation(((table: string) => {
      if (table === 'profiles') {
        return {
          select: vi.fn().mockImplementation((cols: string) => {
            if (cols.includes('role_assignments')) {
              return Promise.resolve({ data: serverRows, error: null });
            }
            return {
              ilike: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
              }),
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
                order: vi.fn().mockReturnValue({
                  limit: vi.fn().mockReturnValue({
                    maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
                  }),
                }),
              }),
            };
          }),
          insert: vi.fn().mockReturnValue({
            select: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: null,
                error: { message: 'RLS blocked client insert', status: 403 },
              }),
            }),
          }),
        } as never;
      }
      return {
        select: vi.fn().mockResolvedValue({ data: [], error: null }),
      } as never;
    }) as never);

    const res = await userManagementService.bulkCreateUserAccounts(candidates);

    expect(res.createdCount).toBe(6);
    expect(res.syncedCount).toBe(6);
    expect(res.failedSyncCount).toBe(0);
    expect(batchRemoveTombstoneSpy).toHaveBeenCalledTimes(1);
    expect(rpcSpy).toHaveBeenCalledWith(
      'sync_bulk_user_accounts',
      expect.objectContaining({
        p_accounts: expect.arrayContaining([
          expect.objectContaining({ email: 'pegawai.uji.001@attibyan.sch.id' }),
          expect.objectContaining({ email: 'pegawai.uji.006@attibyan.sch.id' }),
        ]),
      })
    );

    const stored = userManagementService.getUserAccounts();
    expect(stored).toHaveLength(6);
    expect(stored.every((a) => a.synced_with_supabase === true)).toBe(true);
    expect(stored.every((a) => !a.profile_id.startsWith('prof-'))).toBe(true);
  });

  it('rejects online authenticated bulk creation cleanly if server persistence fails completely so Desktop never creates phantom local accounts missing on Android', async () => {
    saveActiveSupabaseConfig(CANONICAL_SUPABASE_PROJECT_URL, SAMPLE_VALID_JWT);

    saveStoredEmployees([makeEmployee(1), makeEmployee(2)]);
    userManagementService.saveUserAccounts([]);

    vi.spyOn(supabase.auth, 'getSession').mockResolvedValue({
      data: {
        session: {
          user: { id: 'super-admin-uid', email: 'bagus.hidayatullah.040@attibyan.sch.id' },
        } as never,
      },
      error: null,
    });

    vi.spyOn(authProvisioningClient.auth, 'signUp').mockResolvedValue({
      data: { user: null, session: null },
      error: { message: 'rate limit', status: 429 } as never,
    });

    vi.spyOn(supabase, 'rpc').mockResolvedValue({
      data: null,
      error: { message: 'FORBIDDEN_SCOPE: Server menolak penulisan profil' },
      count: null,
      status: 403,
      statusText: 'Forbidden',
    } as never);

    vi.spyOn(supabase, 'from').mockImplementation(((table: string) => {
      if (table === 'profiles') {
        return {
          select: vi.fn().mockReturnValue({
            ilike: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
            }),
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
              order: vi.fn().mockReturnValue({
                limit: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
                }),
              }),
            }),
          }),
          insert: vi.fn().mockReturnValue({
            select: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: null,
                error: { message: 'RLS policy violation', status: 403 },
              }),
            }),
          }),
        } as never;
      }
      return {
        select: vi.fn().mockResolvedValue({ data: [], error: null }),
      } as never;
    }) as never);

    await expect(
      userManagementService.bulkCreateUserAccounts([makeBulkCandidate(1), makeBulkCandidate(2)])
    ).rejects.toThrow(/FORBIDDEN_SCOPE|RLS policy violation/i);

    // Must remain free of any uncreated phantom accounts — zero Desktop vs Android divergence!
    const storedAfter = userManagementService.getUserAccounts();
    expect(storedAfter.some((a) => a.email.includes('pegawai.uji.'))).toBe(false);
    expect(JSON.parse(localStorage.getItem('tibyan_user_accounts_real_v3') || '[]')).toHaveLength(0);
  });

  it('prunes stale synthetic DEV seeds & remotely deleted synced accounts during authoritative fetchRemoteSupabaseProfiles while preserving pending offline drafts until uploaded', async () => {
    saveActiveSupabaseConfig(CANONICAL_SUPABASE_PROJECT_URL, SAMPLE_VALID_JWT);

    const emp1 = makeEmployee(1);
    const emp2 = makeEmployee(2);
    const emp3 = makeEmployee(3);
    saveStoredEmployees([emp1, emp2, emp3]);

    const staleLocalAccounts: UserAccount[] = [
      // 1. Account active on server
      {
        id: 'usr-aaaa0001-0000-0000-0000-000000000001',
        profile_id: 'aaaa0001-0000-0000-0000-000000000001',
        employee_id: emp1.id,
        full_name: emp1.full_name,
        email: emp1.email!,
        role_code: 'pegawai',
        role_codes: ['pegawai'],
        role_name: 'Pegawai / Guru',
        status: 'active',
        is_placeholder_email: false,
        synced_with_supabase: true,
        created_at: '2026-11-01T00:00:00.000Z',
        updated_at: '2026-11-01T00:00:00.000Z',
      },
      // 2. Stale previously-synced account removed on Android/Server
      {
        id: 'usr-aaaa0002-0000-0000-0000-000000000002',
        profile_id: 'aaaa0002-0000-0000-0000-000000000002',
        employee_id: emp2.id,
        full_name: emp2.full_name,
        email: emp2.email!,
        role_code: 'pegawai',
        role_codes: ['pegawai'],
        role_name: 'Pegawai / Guru',
        status: 'active',
        is_placeholder_email: false,
        synced_with_supabase: true,
        created_at: '2026-11-01T00:00:00.000Z',
        updated_at: '2026-11-01T00:00:00.000Z',
      },
      // 3. Stale static DEV canonical seed never pushed to Cloud
      {
        id: 'usr-role-demo-orphan',
        profile_id: 'prof-role-demo-orphan',
        employee_id: emp3.id,
        full_name: 'Static DEV Phantom',
        email: 'phantom.dev@tibyan.sch.id',
        role_code: 'pegawai',
        role_codes: ['pegawai'],
        role_name: 'Pegawai / Guru',
        status: 'active',
        is_placeholder_email: true,
        synced_with_supabase: false,
        created_at: '2026-11-01T00:00:00.000Z',
        updated_at: '2026-11-01T00:00:00.000Z',
      },
      // 4. Genuine offline pending creation waiting upload
      {
        id: 'usr-offline-draft',
        profile_id: 'prof-offline-draft',
        employee_id: null,
        full_name: 'Akun Offline Tertunda',
        email: 'offline.pending@attibyan.sch.id',
        role_code: 'pegawai',
        role_codes: ['pegawai'],
        role_name: 'Pegawai / Guru',
        status: 'active',
        is_placeholder_email: false,
        synced_with_supabase: false,
        pending_cloud_sync: true,
        created_at: '2026-11-16T00:00:00.000Z',
        updated_at: '2026-11-16T00:00:00.000Z',
      },
    ];
    userManagementService.saveUserAccounts(staleLocalAccounts);

    const serverRows = [
      buildRemoteProfileRow(
        'aaaa0001-0000-0000-0000-000000000001',
        emp1.email!,
        emp1.full_name,
        emp1.id
      ),
    ];

    vi.spyOn(supabase, 'from').mockImplementation(((table: string) => {
      if (table === 'profiles') {
        return {
          select: vi.fn().mockResolvedValue({ data: serverRows, error: null }),
        } as never;
      }
      return {
        select: vi.fn().mockResolvedValue({ data: [], error: null }),
      } as never;
    }) as never);

    const reconciled = await userManagementService.fetchRemoteSupabaseProfiles({ force: true });
    const emails = reconciled.map((a) => a.email);

    expect(emails).toContain(emp1.email!);
    expect(emails).toContain('offline.pending@attibyan.sch.id');
    expect(emails).not.toContain(emp2.email!);
    expect(emails).not.toContain('phantom.dev@tibyan.sch.id');
    expect(reconciled).toHaveLength(2);
  });

  it('AdminUsersPage force-refreshes configs, pending uploads, employees & profiles sequentially bypassing stale 20s cache so Desktop & Android match', async () => {
    saveActiveSupabaseConfig(CANONICAL_SUPABASE_PROJECT_URL, SAMPLE_VALID_JWT);

    useUIStore.setState({ locale: 'id', theme: 'light', activeViewMode: 'admin' });
    useAuthStore.setState({
      isAuthenticated: true,
      isDemoSession: false,
      profile: {
        id: 'aaaa0001-0000-0000-0000-000000000001',
        auth_user_id: 'a0000001-0000-0000-0000-000000000001',
        employee_id: null,
        institution_id: INST_IKHWAN,
        full_name: 'Bagus Hidayatullah',
        email: 'bagus.hidayatullah.040@attibyan.sch.id',
        phone: null,
        avatar_url: null,
        preferred_language: 'id',
        preferred_theme: 'system',
        status: 'active',
        created_at: '2026-11-01T00:00:00.000Z',
        updated_at: '2026-11-01T00:00:00.000Z',
      },
      assignedRoles: [
        {
          id: 'ra-1',
          profile_id: 'aaaa0001-0000-0000-0000-000000000001',
          role_id: 'r-super',
          role_code: 'super_admin',
          role_name: 'Super Admin',
          institution_id: null,
          scope_type: 'global',
          scope_id: null,
          created_at: '2026-11-01T00:00:00.000Z',
        },
      ],
    });

    const callOrder: string[] = [];
    const serverAccounts: UserAccount[] = [
      {
        id: 'usr-aaaa0001-0000-0000-0000-000000000001',
        profile_id: 'aaaa0001-0000-0000-0000-000000000001',
        employee_id: 'emp-sync-001',
        full_name: 'Pegawai Uji 001',
        email: 'pegawai.uji.001@attibyan.sch.id',
        role_code: 'super_admin',
        role_codes: ['super_admin'],
        role_name: 'Super Admin',
        status: 'active',
        is_placeholder_email: false,
        synced_with_supabase: true,
        created_at: '2026-11-01T00:00:00.000Z',
        updated_at: '2026-11-01T00:00:00.000Z',
      },
      {
        id: 'usr-aaaa0002-0000-0000-0000-000000000002',
        profile_id: 'aaaa0002-0000-0000-0000-000000000002',
        employee_id: 'emp-sync-002',
        full_name: 'Pegawai Uji 002',
        email: 'pegawai.uji.002@attibyan.sch.id',
        role_code: 'pegawai',
        role_codes: ['pegawai'],
        role_name: 'Pegawai / Guru',
        status: 'active',
        is_placeholder_email: false,
        synced_with_supabase: true,
        created_at: '2026-11-01T00:00:00.000Z',
        updated_at: '2026-11-01T00:00:00.000Z',
      },
    ];

    vi.spyOn(cloudSyncService, 'pullAllCloudConfigs').mockImplementation(async (force) => {
      callOrder.push(`configs:${String(force)}`);
    });
    vi.spyOn(userManagementService, 'syncPendingLocalAccountsToSupabase').mockImplementation(
      async () => {
        callOrder.push('pending');
        return { uploaded: 0, remainingPending: 0 };
      }
    );
    vi.spyOn(employeeService, 'syncEmployeesFromRemote').mockImplementation(async (opts) => {
      callOrder.push(`employees:${String(opts?.force)}`);
      saveStoredEmployees([makeEmployee(1), makeEmployee(2)]);
      return { success: true, remoteCount: 2, updatedCount: 0 };
    });
    const fetchProfilesSpy = vi
      .spyOn(userManagementService, 'fetchRemoteSupabaseProfiles')
      .mockImplementation(async (opts) => {
        callOrder.push(`profiles:${String(opts?.force)}`);
        userManagementService.saveUserAccounts(serverAccounts);
        return serverAccounts;
      });

    render(
      <MemoryRouter>
        <AdminUsersPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(fetchProfilesSpy).toHaveBeenCalledWith({ force: true });
      expect(screen.getAllByText('Pegawai Uji 002').length).toBeGreaterThanOrEqual(1);
    });

    expect(callOrder).toEqual(['configs:true', 'pending', 'employees:true', 'profiles:true']);
  });
});
