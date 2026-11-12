import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  isValidUuid,
  getDeterministicEmployeeUuid,
  resolveLiveEmployeeUuid,
  syncResolveEmployeeUuid,
} from '../utils/uuid';
import { employeeMetricService } from '../modules/dashboard/services/employeeMetricService';
import { supabase } from '../lib/supabase';

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: vi.fn(),
  },
  isSupabaseConfigured: vi.fn(() => true),
}));

type MockQueryBuilder = ReturnType<typeof supabase.from>;

describe('UUID Resolution and Database Safety Boundary', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('1. isValidUuid', () => {
    it('accepts standard RFC 4122 lowercase UUID', () => {
      expect(isValidUuid('bbbbbbbb-0098-0000-0000-000000000062')).toBe(true);
      expect(isValidUuid('11111111-1111-1111-1111-111111111111')).toBe(true);
    });

    it('accepts uppercase and mixed-case UUID', () => {
      expect(isValidUuid('BBBBBBBB-0098-0000-0000-000000000062')).toBe(true);
    });

    it('rejects mock string IDs (emp-098, emp-001, etc.)', () => {
      expect(isValidUuid('emp-098')).toBe(false);
      expect(isValidUuid('emp-001')).toBe(false);
      expect(isValidUuid('TYB-IKH-260043')).toBe(false);
    });

    it('rejects null, undefined, empty, or malformed strings', () => {
      expect(isValidUuid(null)).toBe(false);
      expect(isValidUuid(undefined)).toBe(false);
      expect(isValidUuid('')).toBe(false);
      expect(isValidUuid('not-a-uuid')).toBe(false);
      expect(isValidUuid('bbbbbbbb-0098-0000-0000-00000000006')).toBe(false); // 35 chars
    });
  });

  describe('2. getDeterministicEmployeeUuid (matches Migration 018)', () => {
    it('accurately resolves emp-001 to bbbbbbbb-0001-0000-0000-000000000001', () => {
      expect(getDeterministicEmployeeUuid('emp-001')).toBe(
        'bbbbbbbb-0001-0000-0000-000000000001'
      );
    });

    it('accurately resolves emp-010 to bbbbbbbb-0010-0000-0000-00000000000a (hex 0x0a = 10)', () => {
      expect(getDeterministicEmployeeUuid('emp-010')).toBe(
        'bbbbbbbb-0010-0000-0000-00000000000a'
      );
    });

    it('accurately resolves emp-043 to bbbbbbbb-0043-0000-0000-00000000002b (hex 0x2b = 43)', () => {
      expect(getDeterministicEmployeeUuid('emp-043')).toBe(
        'bbbbbbbb-0043-0000-0000-00000000002b'
      );
    });

    it('accurately resolves emp-098 to bbbbbbbb-0098-0000-0000-000000000062 (hex 0x62 = 98)', () => {
      expect(getDeterministicEmployeeUuid('emp-098')).toBe(
        'bbbbbbbb-0098-0000-0000-000000000062'
      );
    });

    it('accurately resolves emp-135 to bbbbbbbb-0135-0000-0000-000000000087 (hex 0x87 = 135)', () => {
      expect(getDeterministicEmployeeUuid('emp-135')).toBe(
        'bbbbbbbb-0135-0000-0000-000000000087'
      );
    });

    it('returns the UUID itself if already valid', () => {
      const uuid = 'bbbbbbbb-0098-0000-0000-000000000062';
      expect(getDeterministicEmployeeUuid(uuid)).toBe(uuid);
    });
  });

  describe('3. resolveLiveEmployeeUuid and syncResolveEmployeeUuid', () => {
    it('resolves synchronously via syncResolveEmployeeUuid', () => {
      expect(syncResolveEmployeeUuid('emp-098')).toBe(
        'bbbbbbbb-0098-0000-0000-000000000062'
      );
    });

    it('resolves asynchronously and caches the resolved UUID', async () => {
      const resolved = await resolveLiveEmployeeUuid('emp-098');
      expect(resolved).toBe('bbbbbbbb-0098-0000-0000-000000000062');
      expect(syncResolveEmployeeUuid('emp-098')).toBe('bbbbbbbb-0098-0000-0000-000000000062');
    });
  });

  describe('4. employeeMetricService with emp-098', () => {
    it('queries Supabase using resolved UUID and produces no partial errors', async () => {
      const requestedIds: Record<string, string[]> = {};

      vi.mocked(supabase.from).mockImplementation((table: string) => {
        if (!requestedIds[table]) requestedIds[table] = [];

        const mockBuilder = {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockImplementation((col: string, val: string) => {
            if (col === 'employee_id' || col === 'id') {
              requestedIds[table].push(val);
            }
            return mockBuilder;
          }),
          in: vi.fn().mockReturnThis(),
          order: vi.fn().mockReturnThis(),
          limit: vi.fn().mockResolvedValue({ data: [], error: null }),
          maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
          then: vi.fn().mockImplementation((fn) => Promise.resolve({ data: [], error: null }).then(fn)),
        };
        return mockBuilder as unknown as MockQueryBuilder;
      });

      const envelope = await employeeMetricService.getMetrics('emp-098', false);

      expect(envelope.isRealData).toBe(true);
      expect(envelope.hasPartialError).toBe(false);
      expect(envelope.partialErrors).toEqual({});

      // Verify that every table query received the valid UUID instead of "emp-098"
      expect(requestedIds['employees']).toContain('bbbbbbbb-0098-0000-0000-000000000062');
      expect(requestedIds['leave_requests']).toContain('bbbbbbbb-0098-0000-0000-000000000062');
      expect(requestedIds['leave_balances']).toContain('bbbbbbbb-0098-0000-0000-000000000062');
      expect(requestedIds['employee_documents']).toContain('bbbbbbbb-0098-0000-0000-000000000062');
      expect(requestedIds['paychecks']).toContain('bbbbbbbb-0098-0000-0000-000000000062');

      // None of the table queries should have received raw "emp-098"
      expect(requestedIds['leave_requests']).not.toContain('emp-098');
      expect(requestedIds['employee_documents']).not.toContain('emp-098');
      expect(requestedIds['paychecks']).not.toContain('emp-098');
    });
  });
});
