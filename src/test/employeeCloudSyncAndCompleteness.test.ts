import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  employeeService,
  CORE_EMPLOYEE_DB_COLUMNS,
  EXTENDED_EMPLOYEE_DB_COLUMNS,
  sanitizeEmployeePayload,
} from '../modules/employees/employeeService';
import {
  getStoredEmployees,
  saveStoredEmployees,
  STORAGE_EMPLOYEES_KEY,
  INITIAL_EMPLOYEES,
} from '../modules/employees/initialEmployees';
import { calculateCompleteness } from '../modules/employees/employeeCompleteness';
import { supabase } from '../lib/supabase';
import type { Employee } from '../types/employee';

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: vi.fn(),
  },
  isSupabaseConfigured: vi.fn(() => true),
  hasAuthenticatedSupabaseSession: vi.fn(async () => true),
}));

describe('Employee Cloud Sync, UUID Resolution & Completeness Parity', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.removeItem(STORAGE_EMPLOYEES_KEY);
    saveStoredEmployees(INITIAL_EMPLOYEES);
  });

  describe('1. Column Sanitization and Database Boundaries', () => {
    it('properly whitelists core columns and discards extraneous UI properties', () => {
      const dirty = {
        full_name: 'Zainal Abidin',
        phone: '081200000098',
        primary_assignment: { id: 'asg-1' },
        assignments: [{ id: 'asg-1' }],
        extra_garbage: 12345,
      };
      const cleaned = sanitizeEmployeePayload(dirty, CORE_EMPLOYEE_DB_COLUMNS);
      expect(cleaned).toHaveProperty('full_name', 'Zainal Abidin');
      expect(cleaned).toHaveProperty('phone', '081200000098');
      expect(cleaned).not.toHaveProperty('primary_assignment');
      expect(cleaned).not.toHaveProperty('assignments');
      expect(cleaned).not.toHaveProperty('extra_garbage');
    });

    it('supports extended columns when requested', () => {
      const payload = {
        full_name: 'Fattah Harahap',
        education: 'S1 Ilmu Komputer',
        sk_number: '001/SK/2026',
        random_field: 'skip_me',
      };
      const cleaned = sanitizeEmployeePayload(payload, EXTENDED_EMPLOYEE_DB_COLUMNS);
      expect(cleaned).toHaveProperty('education', 'S1 Ilmu Komputer');
      expect(cleaned).toHaveProperty('sk_number', '001/SK/2026');
      expect(cleaned).not.toHaveProperty('random_field');
    });
  });

  describe('2. updateEmployee with Safe UUID Resolution', () => {
    it('resolves string emp-098 to valid RFC 4122 UUID and updates Supabase and LocalStorage', async () => {
      let targetEqId = '';
      const mockUpdate = vi.fn().mockReturnValue({
        eq: vi.fn((col, val) => {
          if (col === 'id') targetEqId = val;
          return {
            select: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: {
                  id: 'bbbbbbbb-0098-0000-0000-000000000062',
                  full_name: 'FATTAH ALISYAHPUTRA HARAHAP',
                },
                error: null,
              }),
            }),
          };
        }),
      });

      const mockHistory = vi.fn().mockReturnValue({
        insert: vi.fn().mockResolvedValue({ data: null, error: null }),
      });

      vi.mocked(supabase.from).mockImplementation((table: string) => {
        if (table === 'employees') {
          return {
            update: mockUpdate,
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                single: vi.fn().mockResolvedValue({
                  data: {
                    id: 'bbbbbbbb-0098-0000-0000-000000000062',
                    full_name: 'FATTAH ALISYAHPUTRA HARAHAP, S.Pd.',
                    email: 'fattah.alisyahputra.harahap.s.pd@tibyan.sch.id',
                    employee_code: 'TYB-IKH-260043',
                  },
                  error: null,
                }),
              }),
            }),
          } as unknown as ReturnType<typeof supabase.from>;
        }
        if (table === 'employee_assignments') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({ data: [], error: null }),
            }),
          } as unknown as ReturnType<typeof supabase.from>;
        }
        if (table === 'employee_history') {
          return mockHistory() as unknown as ReturnType<typeof supabase.from>;
        }
        return {} as unknown as ReturnType<typeof supabase.from>;
      });

      const updated = await employeeService.updateEmployee(
        'emp-098',
        { full_name: 'FATTAH ALISYAHPUTRA HARAHAP' },
        'Uji pembaruan nama'
      );

      // Verify PostgreSQL received resolved UUID, NEVER the raw 'emp-098'
      expect(targetEqId).toBe('bbbbbbbb-0098-0000-0000-000000000062');
      expect(updated.full_name).toBe('FATTAH ALISYAHPUTRA HARAHAP');

      // Verify local cache is also updated immediately
      const stored = getStoredEmployees();
      const fattahInStore = stored.find((e) => e.id === 'emp-098');
      expect(fattahInStore?.full_name).toBe('FATTAH ALISYAHPUTRA HARAHAP');
    });
  });

  describe('3. Completeness Calculation Parity (38% vs 56%)', () => {
    it('evaluates static initial Fattah seed to exactly 15 of 39 fields (38%)', () => {
      const initialFattah = INITIAL_EMPLOYEES.find((e) => e.id === 'emp-098');
      expect(initialFattah).toBeDefined();

      const comp = calculateCompleteness(initialFattah!);
      expect(comp.total).toBe(39);
      expect(comp.filled).toBe(15);
      expect(comp.percentage).toBe(38);
    });

    it('evaluates updated Fattah record with 7 additional filled fields to 22 of 39 fields (56%)', () => {
      const initialFattah = INITIAL_EMPLOYEES.find((e) => e.id === 'emp-098')!;

      // 7 additional fields matching production screenshot
      const enrichedFattah: Employee = {
        ...initialFattah,
        full_name: 'FATTAH ALISYAHPUTRA HARAHAP',
        address: 'Jl. Pesantren No. 12 Medan',
        emergency_contact: {
          name: 'Ibu Fatimah',
          relationship: 'Orang Tua',
          phone: '081234567890',
        },
        bank_account: {
          bank_name: 'Bank Syariah Indonesia (BSI)',
          account_number: '7123456789',
          account_holder: 'FATTAH ALISYAHPUTRA HARAHAP',
        },
      };

      const comp = calculateCompleteness(enrichedFattah);
      expect(comp.total).toBe(39);
      expect(comp.filled).toBe(22);
      expect(comp.percentage).toBe(56);
    });
  });

  describe('4. Bidirectional Reconciler (syncEmployeesFromRemote)', () => {
    it('reconciles remote employee snapshot into localStorage cache and triggers update', () => {
      const initialFattah = getStoredEmployees().find((e) => e.id === 'emp-098');
      expect(initialFattah?.full_name).toBe('ZAINAL ABIDIN, S.Pd.');

      const remoteRows = [
        {
          id: 'bbbbbbbb-0098-0000-0000-000000000062',
          employee_code: 'TYB-IKH-260043',
          full_name: 'FATTAH ALISYAHPUTRA HARAHAP',
          phone: '081200000098',
          email: 'zainal.abidin.043@example.test',
          address: 'Komplek Pondok At-Tibyan',
          emergency_contact: {
            name: 'Keluarga Fattah',
            relationship: 'Orang Tua',
            phone: '081234567890',
          },
          bank_account: {
            bank_name: 'BSI',
            account_number: '700123456',
            account_holder: 'FATTAH ALISYAHPUTRA',
          },
          updated_at: '2026-11-02T08:00:00Z',
        },
      ];

      const result = employeeService.reconcileRemoteEmployees(remoteRows);
      expect(result.success).toBe(true);
      expect(result.updatedCount).toBe(1);

      // Verify local cache is now hydrated with production cloud data
      const stored = getStoredEmployees();
      const reconciled = stored.find((e) => e.id === 'emp-098');
      expect(reconciled?.full_name).toBe('FATTAH ALISYAHPUTRA HARAHAP');
      expect(reconciled?.address).toBe('Komplek Pondok At-Tibyan');
      expect(reconciled?.bank_account?.bank_name).toBe('BSI');

      // Completeness score is now elevated from 49%
      const comp = calculateCompleteness(reconciled);
      expect(comp.filled).toBeGreaterThan(19);
    });
  });

  describe('5. generateEmployeeSeedSql', () => {
    it('produces valid idempotent SQL script for 135 employees with deterministic UUIDs', () => {
      const sql = employeeService.generateEmployeeSeedSql();
      expect(sql).toContain('TIBYAN EMPLOYEE HUB — IDEMPOTENT MASTER EMPLOYEES SEED');
      expect(sql).toContain('ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS education TEXT;');
      expect(sql).toContain('bbbbbbbb-0098-0000-0000-000000000062');
      expect(sql).toContain('bbbbbbbb-0001-0000-0000-000000000001');
      expect(sql).toContain('UPDATE public.profiles p SET employee_id = e.id');
    });
  });
});
