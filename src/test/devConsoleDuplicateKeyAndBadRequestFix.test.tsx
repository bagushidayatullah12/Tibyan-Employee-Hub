import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import { AdminUsersPage } from '../pages/admin/AdminUsersPage';
import { useAuthStore } from '../stores/useAuthStore';
import {
  userManagementService,
  ensureUniqueAccountIds,
} from '../services/userManagementService';
import { employeeService } from '../modules/employees/employeeService';
import { employeeMetricService } from '../modules/dashboard/services/employeeMetricService';
import { leaderMetricService } from '../modules/dashboard/services/leaderMetricService';
import { reportService } from '../modules/reports/reportService';
import { kpiService } from '../services/kpiService';
import { verificationService } from '../services/verificationService';
import { unitLeaveQuotaService } from '../modules/leave/unitLeaveQuotaService';
import * as supabaseModule from '../lib/supabase';
import { supabase } from '../lib/supabase';
import type { UserAccount } from '../types/userManagement';

type ChainableMock = Record<string, ReturnType<typeof vi.fn>>;

describe('DevTools Console Duplicate Key & PostgREST 400 Bad Request Fixes', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    userManagementService.resetRemoteProfilesSyncGuards();
    employeeService.resetSyncGuards();

    useAuthStore.setState({
      profile: {
        id: '10000000-0000-4000-8000-000000000001',
        auth_user_id: '20000000-0000-4000-8000-000000000001',
        full_name: 'Admin Simulasi Sistem',
        email: 'admin.simulasi@example.test',
        institution_id: '11111111-1111-1111-1111-111111111111',
        status: 'active',
        preferred_language: 'id',
        preferred_theme: 'system',
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
      isAuthenticated: true,
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  describe('1. Duplicate React Key `usr-aaaaaaaa` / `mobile-card-usr-aaaaaaaa` Prevention', () => {
    it('ensureUniqueAccountIds heals colliding `usr-aaaaaaaa` IDs without touching unique IDs', () => {
      const collidingAccounts: UserAccount[] = [
        {
          id: 'usr-aaaaaaaa',
          profile_id: 'aaaaaaaa-0001-0000-0000-000000000001',
          full_name: 'Pegawai Simulasi Satu',
          email: 'simulasi.satu@example.test',
          role_code: 'pegawai',
          role_name: 'Pegawai / Guru',
          status: 'active',
          is_placeholder_email: false,
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
        },
        {
          id: 'usr-aaaaaaaa',
          profile_id: 'aaaaaaaa-0002-0000-0000-000000000002',
          full_name: 'Pegawai Simulasi Dua',
          email: 'simulasi.dua@example.test',
          role_code: 'admin_hr',
          role_name: 'Admin HR',
          status: 'active',
          is_placeholder_email: false,
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
        },
        {
          id: 'usr-unique-existing',
          profile_id: '30000000-0000-4000-8000-000000000003',
          full_name: 'Pegawai Simulasi Tiga',
          email: 'simulasi.tiga@example.test',
          role_code: 'pegawai',
          role_name: 'Pegawai / Guru',
          status: 'active',
          is_placeholder_email: false,
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
        },
      ];

      const healed = ensureUniqueAccountIds(collidingAccounts);
      const ids = healed.map((a) => a.id);

      expect(new Set(ids).size).toBe(3);
      expect(ids[0]).toBe('usr-aaaaaaaa-0001-0000-0000-000000000001');
      expect(ids[1]).toBe('usr-aaaaaaaa-0002-0000-0000-000000000002');
      expect(ids[2]).toBe('usr-unique-existing');
    });

    it('heals cached colliding `usr-aaaaaaaa` IDs in localStorage and renders AdminUsersPage with zero React key errors', () => {
      const legacyCollidingCache: UserAccount[] = [
        {
          id: 'usr-aaaaaaaa',
          profile_id: 'aaaaaaaa-1001-0000-0000-000000000001',
          full_name: 'Kandidat Uji Alpha',
          email: 'uji.alpha@example.test',
          institution_id: '11111111-1111-1111-1111-111111111111',
          branch_name: 'Ponpes At Tibyan Ikhwan',
          role_code: 'pegawai',
          role_name: 'Pegawai / Guru',
          status: 'active',
          is_placeholder_email: false,
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
        },
        {
          id: 'usr-aaaaaaaa',
          profile_id: 'aaaaaaaa-1002-0000-0000-000000000002',
          full_name: 'Kandidat Uji Beta',
          email: 'uji.beta@example.test',
          institution_id: '11111111-1111-1111-1111-111111111111',
          branch_name: 'Ponpes At Tibyan Ikhwan',
          role_code: 'admin_hr',
          role_name: 'Admin HR',
          status: 'active',
          is_placeholder_email: false,
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
        },
      ];
      localStorage.setItem(
        'tibyan_user_accounts_real_v3',
        JSON.stringify(legacyCollidingCache)
      );

      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      act(() => {
        render(<AdminUsersPage />);
      });

      const accounts = userManagementService.getUserAccounts();
      const duplicateKeyLogs = errorSpy.mock.calls.filter((args) =>
        args.some((arg) => String(arg).includes('same key'))
      );

      expect(new Set(accounts.map((a) => a.id)).size).toBe(accounts.length);
      expect(duplicateKeyLogs).toHaveLength(0);
    });

    it('fetchRemoteSupabaseProfiles assigns distinct IDs even when multiple remote profile UUIDs start with aaaaaaaa-', async () => {
      vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(true);

      const remoteProfileRows = [
        {
          id: 'aaaaaaaa-0001-0000-0000-000000000001',
          auth_user_id: null,
          employee_id: null,
          institution_id: '11111111-1111-1111-1111-111111111111',
          full_name: 'Pengguna Remote Satu',
          email: 'remote.satu@example.test',
          phone: null,
          avatar_url: null,
          status: 'active',
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
          employees: null,
          institutions: { name: 'Ponpes At Tibyan Ikhwan' },
          role_assignments: [{ role_id: 'r-1', roles: { code: 'pegawai' } }],
        },
        {
          id: 'aaaaaaaa-0002-0000-0000-000000000002',
          auth_user_id: null,
          employee_id: null,
          institution_id: '11111111-1111-1111-1111-111111111111',
          full_name: 'Pengguna Remote Dua',
          email: 'remote.dua@example.test',
          phone: null,
          avatar_url: null,
          status: 'active',
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
          employees: null,
          institutions: { name: 'Ponpes At Tibyan Ikhwan' },
          role_assignments: [{ role_id: 'r-2', roles: { code: 'admin_hr' } }],
        },
      ];

      vi.spyOn(supabase, 'from').mockImplementation(((table: string) => {
        if (table === 'profiles') {
          return {
            select: vi
              .fn()
              .mockResolvedValue({ data: remoteProfileRows, error: null }),
          } as unknown as ChainableMock;
        }
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockResolvedValue({ data: [], error: null }),
        } as unknown as ChainableMock;
      }) as never);

      const accounts = await userManagementService.fetchRemoteSupabaseProfiles();
      const first = accounts.find((a) => a.email === 'remote.satu@example.test');
      const second = accounts.find((a) => a.email === 'remote.dua@example.test');

      expect(first?.id).toBe('usr-aaaaaaaa-0001-0000-0000-000000000001');
      expect(second?.id).toBe('usr-aaaaaaaa-0002-0000-0000-000000000002');
      expect(first?.id).not.toBe(second?.id);
    });
  });

  describe('2. PostgREST 400 Bad Request Schema & Query Alignment', () => {
    it('employeeService.syncEmployeesFromRemote uses disambiguated FK hint and valid schema columns', async () => {
      vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(true);

      const capturedSelects: string[] = [];
      vi.spyOn(supabase, 'from').mockImplementation(((table: string) => {
        if (table === 'employees') {
          return {
            select: vi.fn((cols: string) => {
              capturedSelects.push(cols);
              return Promise.resolve({ data: [], error: null });
            }),
          } as unknown as ChainableMock;
        }
        return {
          select: vi.fn().mockResolvedValue({ data: [], error: null }),
        } as unknown as ChainableMock;
      }) as never);

      await employeeService.syncEmployeesFromRemote();

      expect(capturedSelects[0]).toContain(
        'employee_assignments!employee_assignments_employee_id_fkey'
      );
      expect(capturedSelects[0]).toContain('effective_from');
      expect(capturedSelects[0]).toContain('effective_to');
      expect(capturedSelects[0]).not.toContain('position_title');
      expect(capturedSelects[0]).not.toContain('assignment_type');
      expect(capturedSelects[0]).not.toContain('start_date');
      expect(capturedSelects[0]).not.toContain('end_date');
      expect(capturedSelects[0]).not.toMatch(/institution_id,\s*division_id,/);
    });

    it('employeeMetricService.getMetrics uses disambiguated FK hint on employee_assignments', async () => {
      vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(true);

      const employeeSelects: string[] = [];
      vi.spyOn(supabase, 'from').mockImplementation(((table: string) => {
        const builder: ChainableMock = {
          select: vi.fn((cols: string) => {
            if (table === 'employees') employeeSelects.push(cols);
            return builder;
          }),
          eq: vi.fn().mockReturnThis(),
          order: vi.fn().mockReturnThis(),
          limit: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn().mockResolvedValue({ data: { id: 'bbbbbbbb-0001-0000-0000-000000000001', full_name: 'Simulasi', joined_date: '2026-01-01' }, error: null }),
          then: vi.fn((fn: (res: unknown) => unknown) =>
            Promise.resolve({ data: [], error: null, count: 0 }).then(fn)
          ),
        };
        return builder;
      }) as never);

      await employeeMetricService.getMetrics(
        'bbbbbbbb-0001-0000-0000-000000000001',
        false
      );

      expect(employeeSelects[0]).toContain(
        'employee_assignments!employee_assignments_employee_id_fkey'
      );
    });

    it('reportService queries employee_documents and employment_contracts using valid schema columns and UUID filters', async () => {
      vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(true);

      const queriedSelects: Array<{ table: string; select: string; eqCols: Array<[string, unknown]> }> = [];

      vi.spyOn(supabase, 'from').mockImplementation(((table: string) => {
        const record = { table, select: '', eqCols: [] as Array<[string, unknown]> };
        queriedSelects.push(record);
        const builder: ChainableMock = {
          select: vi.fn((cols: string) => {
            record.select = cols;
            return builder;
          }),
          order: vi.fn().mockReturnThis(),
          eq: vi.fn((col: string, val: unknown) => {
            record.eqCols.push([col, val]);
            return builder;
          }),
          gte: vi.fn().mockReturnThis(),
          lte: vi.fn().mockReturnThis(),
          then: vi.fn((fn: (res: unknown) => unknown) => {
            if (table === 'employee_documents') {
              return Promise.resolve({
                data: [
                  {
                    id: 'doc-1',
                    category_code: 'ktp_kk',
                    title: 'Dokumen Uji',
                    verification_status: 'verified',
                    expires_at: null,
                    created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
                    rejection_reason: null,
                    employees: {
                      id: 'emp-sim-1',
                      employee_code: 'SIM-001',
                      full_name: 'Pegawai Simulasi',
                      institutions: { id: '11111111-1111-1111-1111-111111111111', name: 'Ponpes At Tibyan Ikhwan' },
                    },
                  },
                ],
                error: null,
              }).then(fn);
            }
            return Promise.resolve({
              data: [
                {
                  id: 'cnt-1',
                  contract_no: 'PKWT/SIM/001',
                  start_date: '2026-01-01',
                  end_date: '2027-01-01',
                  status: 'active',
                  notes: 'Kontrak simulasi',
                  employees: {
                    id: 'emp-sim-1',
                    employee_code: 'SIM-001',
                    full_name: 'Pegawai Simulasi',
                    institutions: { id: '11111111-1111-1111-1111-111111111111', name: 'Ponpes At Tibyan Ikhwan' },
                  },
                },
              ],
              error: null,
            }).then(fn);
          }),
        };
        return builder;
      }) as never);

      const docReport = await reportService.generateDocumentReport({
        institutionId: '11111111-1111-1111-1111-111111111111',
        status: 'verified',
      });
      const contractReport = await reportService.generateContractReport({
        institutionId: 'not-a-valid-uuid',
      });

      const docQuery = queriedSelects.find((q) => q.table === 'employee_documents')!;
      expect(docQuery.select).toContain('verification_status');
      expect(docQuery.select).toContain('rejection_reason');
      expect(docQuery.select).not.toMatch(/\bstatus\b/);
      expect(docQuery.select).not.toContain('admin_notes');
      expect(docQuery.eqCols).toContainEqual(['verification_status', 'verified']);
      expect(docReport.rows[0]).toContain('verified');

      const contractQuery = queriedSelects.find((q) => q.table === 'employment_contracts')!;
      expect(contractQuery.select).toContain('contract_no');
      expect(contractQuery.select).not.toContain('contract_number');
      expect(contractQuery.eqCols.some(([c]) => c === 'institution_id')).toBe(false);
      expect(contractReport.rows[0]).toContain('PKWT/SIM/001');
    });

    it('leaderMetricService queries approval_instance_steps with effective_approver_id/assigned_profile_id instead of non-existent approver_id', async () => {
      vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(true);

      const orFilters: string[] = [];
      const eqFilters: Array<[string, unknown]> = [];

      vi.spyOn(supabase, 'from').mockImplementation(((table: string) => {
        const builder: ChainableMock = {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn((col: string, val: unknown) => {
            if (table === 'approval_instance_steps') eqFilters.push([col, val]);
            return builder;
          }),
          or: vi.fn((expr: string) => {
            if (table === 'approval_instance_steps') orFilters.push(expr);
            return builder;
          }),
          in: vi.fn().mockReturnThis(),
          lte: vi.fn().mockReturnThis(),
          gte: vi.fn().mockReturnThis(),
          then: vi.fn((fn: (res: unknown) => unknown) => {
            if (table === 'approval_instance_steps') {
              return Promise.resolve({ count: 3, error: null }).then(fn);
            }
            return Promise.resolve({ data: [], error: null }).then(fn);
          }),
        };
        return builder;
      }) as never);

      const profileUuid = 'aaaaaaaa-0099-0000-0000-000000000099';
      const envelope = await leaderMetricService.getLeaderMetrics(profileUuid, 'div-1');

      expect(envelope.data.pendingTeamApprovals).toBe(3);
      expect(orFilters[0]).toContain(
        `effective_approver_id.eq.${profileUuid},assigned_profile_id.eq.${profileUuid}`
      );
      expect(eqFilters.some(([col]) => col === 'approver_id')).toBe(false);
    });

    it('unitLeaveQuotaService upserts schema column `notes` instead of non-existent `reason`', async () => {
      vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(true);

      const capturedPayloads: Array<Record<string, unknown>> = [];
      vi.spyOn(supabase, 'from').mockImplementation((() => ({
        upsert: vi.fn((payload: Record<string, unknown>) => {
          capturedPayloads.push(payload);
          return Promise.resolve({ data: null, error: null });
        }),
      })) as never);

      unitLeaveQuotaService.setEmployeeLeaveOverride({
        employee_id: 'bbbbbbbb-0001-0000-0000-000000000001',
        employee_code: 'SIM-001',
        employee_name: 'Pegawai Simulasi',
        institution_id: '11111111-1111-1111-1111-111111111111',
        year: 2026,
        annual_leave_quota: 15,
        reason: 'Kebijakan resmi yayasan',
      });

      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(capturedPayloads).toHaveLength(1);
      expect(capturedPayloads[0]).toHaveProperty('notes', 'Kebijakan resmi yayasan');
      expect(capturedPayloads[0]).not.toHaveProperty('reason');
    });

    it('kpiService and verificationService skip invalid non-UUID filters instead of triggering PostgREST 400', async () => {
      vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(true);

      const eqCalls: Array<{ table: string; col: string; val: unknown }> = [];
      vi.spyOn(supabase, 'from').mockImplementation(((table: string) => {
        const builder: ChainableMock = {
          select: vi.fn().mockReturnThis(),
          order: vi.fn().mockReturnThis(),
          eq: vi.fn((col: string, val: unknown) => {
            eqCalls.push({ table, col, val });
            return builder;
          }),
          maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
          then: vi.fn((fn: (res: unknown) => unknown) =>
            Promise.resolve({ data: [], error: null }).then(fn)
          ),
        };
        return builder;
      }) as never);

      await kpiService.getKpiRecords({
        institutionId: 'inst-ikhwan-invalid',
        employeeId: 'emp-non-uuid',
      });
      await verificationService.getOfficialLetters({
        institutionId: 'inst-ikhwan-invalid',
        employeeId: 'emp-non-uuid',
      });

      const uuidEqCalls = eqCalls.filter(
        (c) => c.col === 'institution_id' || c.col === 'employee_id'
      );
      expect(uuidEqCalls).toHaveLength(0);
    });
  });
});
