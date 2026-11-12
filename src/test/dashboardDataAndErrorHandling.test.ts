import { describe, it, expect, vi, beforeEach } from 'vitest';
import { executeDbQuery, executeCountQuery } from '../modules/dashboard/dashboardResult';
import { hrMetricService } from '../modules/dashboard/services/hrMetricService';
import { payrollMetricService } from '../modules/dashboard/services/payrollMetricService';
import { pembinaMetricService } from '../modules/dashboard/services/pembinaMetricService';
import { superAdminMetricService } from '../modules/dashboard/services/superAdminMetricService';
import { recruiterMetricService } from '../modules/dashboard/services/recruiterMetricService';
import { employeeMetricService } from '../modules/dashboard/services/employeeMetricService';
import { leaderMetricService } from '../modules/dashboard/services/leaderMetricService';
import { unitMetricService } from '../modules/dashboard/services/unitMetricService';
import { supabase } from '../lib/supabase';

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: vi.fn(),
  },
  isSupabaseConfigured: vi.fn(() => true),
}));

type MockQueryBuilder = ReturnType<typeof supabase.from>;

describe('Tahap 6 — Dashboard Data, Error Handling, and Real Data Boundary', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('1. Centralized Query Error Handling (Preventing Error-to-Zero Masking)', () => {
    it('throws typed DashboardQueryError when database query returns Postgrest error', async () => {
      const mockQueryPromise = Promise.resolve({
        data: null,
        error: {
          message: 'permission denied for table salary_contracts',
          code: '42501',
          details: 'RLS policy violated',
        },
      });

      await expect(executeDbQuery(mockQueryPromise, 'contracts')).rejects.toMatchObject({
        message: '[contracts] permission denied for table salary_contracts',
        code: '42501',
        widgetKey: 'contracts',
      });
    });

    it('throws typed DashboardQueryError when count query fails', async () => {
      const mockCountPromise = Promise.resolve({
        count: null,
        error: {
          message: 'connection timeout to primary database pool',
          code: '08006',
        },
      });

      await expect(executeCountQuery(mockCountPromise, 'audit_count')).rejects.toMatchObject({
        message: '[audit_count] connection timeout to primary database pool',
        code: '08006',
        widgetKey: 'audit_count',
      });
    });

    it('returns valid data when query succeeds', async () => {
      const mockData = [{ id: '1', name: 'Cabang Ikhwan' }];
      const mockPromise = Promise.resolve({ data: mockData, error: null });

      const result = await executeDbQuery(mockPromise, 'institutions');
      expect(result).toEqual(mockData);
    });
  });

  describe('2. Partial Error Handling (One Widget Fails, Others Succeed)', () => {
    it('captures partialErrors when documents query fails in HR dashboard while employees succeed', async () => {
      // Mock employees success
      const mockEmpQuery = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockResolvedValue({
          data: [
            { id: 'emp-1', nik: '3201000000000001', bank_account: { bank_name: 'BSI' }, employment_status: 'permanent', resign_date: null },
            { id: 'emp-2', nik: null, bank_account: null, employment_status: 'contract', resign_date: null },
          ],
          error: null,
        }),
      };

      // Mock documents query failure
      const mockDocQuery = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockResolvedValue({
          data: null,
          error: { message: 'Database relation employee_documents is locked by vacuum' },
        }),
      };

      // Mock contracts query success
      const mockContractQuery = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        then: vi.fn().mockImplementation((fn) => Promise.resolve({ data: [], error: null }).then(fn)),
      };

      // Mock leave query success
      const mockLeaveQuery = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        in: vi.fn().mockResolvedValue({ count: 1, error: null }),
      };

      vi.mocked(supabase.from).mockImplementation((table: string) => {
        if (table === 'employees') return mockEmpQuery as unknown as MockQueryBuilder;
        if (table === 'employee_documents') return mockDocQuery as unknown as MockQueryBuilder;
        if (table === 'employment_contracts') return mockContractQuery as unknown as MockQueryBuilder;
        if (table === 'leave_requests') return mockLeaveQuery as unknown as MockQueryBuilder;
        return { select: vi.fn().mockResolvedValue({ data: [], error: null }) } as unknown as MockQueryBuilder;
      });

      const envelope = await hrMetricService.getMetrics('inst-ikhwan-01', false);

      expect(envelope.hasPartialError).toBe(true);
      expect(envelope.partialErrors.documents).toContain('employee_documents is locked');
      // Despite documents error, employee metrics were successfully calculated!
      expect(envelope.data.totalEmployees).toBe(2);
      expect(envelope.data.incompleteDataCount).toBe(1);
      expect(envelope.isRealData).toBe(true);
      expect(envelope.lastUpdated).toBeDefined();
    });
  });

  describe('3. Scope Validation & Wrong Scope Defense', () => {
    it('rejects HR dashboard query without institutionId', async () => {
      await expect(hrMetricService.getMetrics('')).rejects.toThrow(
        'Institusi belum dipilih untuk metrik Admin HR.'
      );
    });

    it('rejects Payroll dashboard query without institutionId', async () => {
      await expect(payrollMetricService.getMetrics('')).rejects.toThrow(
        'Institusi belum dipilih untuk metrik Admin Payroll.'
      );
    });
  });

  describe('4. Empty State Handling (Clean 0 vs Missing Data)', () => {
    it('returns periodStatus="none" and 0 values without error when branch has no active payroll', async () => {
      vi.mocked(supabase.from).mockReturnValue({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue({ data: [], error: null }),
      } as unknown as MockQueryBuilder);

      const envelope = await payrollMetricService.getMetrics('inst-new-branch');
      expect(envelope.data.periodStatus).toBe('none');
      expect(envelope.data.activePeriodName).toBe('Belum Ada Periode');
      expect(envelope.data.totalGross).toBe(0);
      expect(envelope.data.paychecksCount).toBe(0);
      expect(envelope.hasPartialError).toBe(false);
    });

    it('returns empty recruiter pipeline cleanly when no jobs or candidates exist', async () => {
      vi.mocked(supabase.from).mockReturnValue({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockResolvedValue({ data: [], error: null }),
      } as unknown as MockQueryBuilder);

      const envelope = await recruiterMetricService.getMetrics('inst-01');
      expect(envelope.data.activeJobsCount).toBe(0);
      expect(envelope.data.totalApplicationsCount).toBe(0);
      expect(envelope.data.pendingScreeningCount).toBe(0);
      expect(envelope.hasPartialError).toBe(false);
    });
  });

  describe('5. Employee Profile Completeness Calculation', () => {
    it('handles empty employeeId safely without throwing uncaught exceptions', async () => {
      const envelope = await employeeMetricService.getMetrics('');
      expect(envelope.data.profileCompletenessScore).toBe(0);
      expect(envelope.data.latestPaycheckNumber).toBeNull();
      expect(envelope.hasPartialError).toBe(false);
    });

    it('calculates 100% score for employee with all contacts and documents complete', async () => {
      const mockEmp = {
        title_prefix: 'Ust.',
        full_name: 'MUHAMMAD AL-FATIH, Lc., M.A.',
        title_suffix: 'Lc., M.A.',
        nik: '3201000000000001',
        nip: '26.00.01',
        employee_code: 'TYB-IKH-260001',
        gender: 'L',
        marital_status: 'married',
        blood_type: 'O',
        birth_place: 'Bogor',
        birth_date: '1990-01-01',
        religion: 'Islam',
        primary_assignment: {
          division: { name: 'Pendidikan' },
          unit: { name: 'Tahfidz' },
          position: { name: 'Guru Al-Quran' },
        },
        personnel_status: 'Guru Tetap',
        employment_status: 'permanent',
        device_user_id: '001',
        joined_date: '2020-01-01',
        tenure_text: '6 Tahun',
        sk_date: '2020-01-01',
        sk_number: 'SK/2020/001',
        phone: '081234567890',
        email: 'ustadz@tibyan.sch.id',
        address: 'Jl. Pesantren No. 1',
        emergency_contact: { name: 'Keluarga', relationship: 'Istri', phone: '081298765432' },
        family_members: { spouse: 'Fatimah', children_count: 2 },
        bank_account: { bank_name: 'BSI', account_number: '1234567890', account_holder: 'Muhammad Al-Fatih' },
        education: 'S2 Pendidikan Islam',
        education_records: [
          {
            id: 'edu-1',
            level: 'S2',
            institution_name: 'Universitas Ibnu Khaldun',
            major: 'Pendidikan Islam',
            graduation_year: '2016',
            is_highest: true,
          },
        ],
      };

      vi.mocked(supabase.from).mockImplementation((table: string) => {
        if (table === 'employees') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({ data: mockEmp, error: null }),
          } as unknown as MockQueryBuilder;
        }
        if (table === 'leave_requests') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockResolvedValue({ data: [{ status: 'submitted' }], error: null }),
          } as unknown as MockQueryBuilder;
        }
        if (table === 'leave_balances') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            then: vi.fn().mockImplementation((fn) => Promise.resolve({ data: [{ entitlement: 12, used: 2 }], error: null }).then(fn)),
          } as unknown as MockQueryBuilder;
        }
        if (table === 'employee_documents') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockResolvedValue({ data: [{ verification_status: 'verified' }, { verification_status: 'verified' }], error: null }),
          } as unknown as MockQueryBuilder;
        }
        if (table === 'paychecks') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            in: vi.fn().mockReturnThis(),
            order: vi.fn().mockReturnThis(),
            limit: vi.fn().mockResolvedValue({
              data: [
                {
                  paycheck_no: 'PAY-2026-001',
                  take_home_pay: 5000000,
                  payroll_periods: { hijri_month_name: 'Syawwal', hijri_year: 1447 },
                },
              ],
              error: null,
            }),
          } as unknown as MockQueryBuilder;
        }
        return { select: vi.fn().mockResolvedValue({ data: [], error: null }) } as unknown as MockQueryBuilder;
      });

      const envelope = await employeeMetricService.getMetrics('emp-uuid-1', false);
      expect(envelope.data.profileCompletenessScore).toBe(100);
      expect(envelope.data.remainingLeaveBalance).toBe(10);
      expect(envelope.data.verifiedDocumentsCount).toBe(2);
      expect(envelope.data.latestPaycheckNumber).toBe('PAY-2026-001');
      expect(envelope.data.latestPaycheckNet).toBe(5000000);
      expect(envelope.data.latestPaycheckPeriod).toBe('Syawwal 1447 H');
    });
  });

  describe('6. Real vs Demo Metadata Indicator', () => {
    it('correctly tags isRealData=true for live database and isRealData=false for demo session', async () => {
      vi.mocked(supabase.from).mockReturnValue({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue({ data: [], error: null }),
      } as unknown as MockQueryBuilder);

      const liveEnvelope = await payrollMetricService.getMetrics('inst-01', false);
      expect(liveEnvelope.isRealData).toBe(true);

      const demoEnvelope = await payrollMetricService.getMetrics('inst-01', true);
      expect(demoEnvelope.isRealData).toBe(false);
    });
  });

  describe('7. Leader & Unit Scoping Integrity', () => {
    it('scopes unit metrics to designated members without leaking other units', async () => {
      vi.mocked(supabase.from).mockImplementation((table: string) => {
        if (table === 'employee_assignments') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockResolvedValue({
              data: [{ employee_id: 'emp-u1' }, { employee_id: 'emp-u2' }, { employee_id: 'emp-u3' }],
              error: null,
            }),
          } as unknown as MockQueryBuilder;
        }
        if (table === 'leave_requests') {
          return {
            select: vi.fn().mockReturnThis(),
            in: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            lte: vi.fn().mockReturnThis(),
            gte: vi.fn().mockResolvedValue({ count: 1, error: null }),
          } as unknown as MockQueryBuilder;
        }
        return { select: vi.fn().mockResolvedValue({ data: [], error: null }) } as unknown as MockQueryBuilder;
      });

      const envelope = await unitMetricService.getMetrics('prof-kaunit-1', 'unit-tahfidz');
      expect(envelope.data.unitMembersCount).toBe(3);
      expect(envelope.data.onLeaveTodayCount).toBe(1);
      expect(envelope.data.presentTodayCount).toBe(2);
      expect(envelope.data.attendanceRateToday).toBe(67);
    });

    it('scopes division head metrics to subordinate units under their division', async () => {
      vi.mocked(supabase.from).mockImplementation((table: string) => {
        if (table === 'units') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockResolvedValue({ data: [{ id: 'unit-1' }, { id: 'unit-2' }], error: null }),
          } as unknown as MockQueryBuilder;
        }
        if (table === 'employee_assignments') {
          return {
            select: vi.fn().mockReturnThis(),
            in: vi.fn().mockResolvedValue({
              data: [{ employee_id: 'emp-1' }, { employee_id: 'emp-2' }],
              error: null,
            }),
          } as unknown as MockQueryBuilder;
        }
        if (table === 'approval_instance_steps') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            then: vi.fn().mockImplementation((fn) => Promise.resolve({ count: 2, error: null }).then(fn)),
          } as unknown as MockQueryBuilder;
        }
        return {
          select: vi.fn().mockReturnThis(),
          in: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          lte: vi.fn().mockReturnThis(),
          gte: vi.fn().mockResolvedValue({ data: [], error: null }),
        } as unknown as MockQueryBuilder;
      });

      const envelope = await leaderMetricService.getLeaderMetrics('prof-kadiv-1', 'div-akademik');
      expect(envelope.data.subordinatesCount).toBe(2);
      expect(envelope.data.pendingTeamApprovals).toBe(2);
    });

    it('returns demo fixtures for Super Admin when isDemoSession is true', async () => {
      const envelope = await superAdminMetricService.getMetrics(true);
      expect(envelope.isRealData).toBe(false);
      expect(envelope.data.totalInstitutions).toBe(2);
      expect(envelope.data.databaseHealth).toBe('healthy');
    });

    it('returns demo fixtures for Pembina Yayasan when isDemoSession is true', async () => {
      const envelope = await pembinaMetricService.getMetrics(undefined, true);
      expect(envelope.isRealData).toBe(false);
      expect(envelope.data.totalEmployees).toBe(135);
      expect(envelope.data.ikhwanCount).toBe(115);
      expect(envelope.data.akhwatCount).toBe(20);
    });
  });
});
