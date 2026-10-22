import { describe, it, expect } from 'vitest';
import type {
  PembinaDashboardMetrics,
  HRDashboardMetrics,
  PayrollDashboardMetrics,
  LeaderDashboardMetrics,
} from '../types/dashboard';

describe('Dashboard Role-Tailored Indicators & Metrics Calculation', () => {
  describe('Pembina Yayasan (Consolidated Multi-Branch Dashboard)', () => {
    it('accurately calculates consolidated totals across Ikhwan and Akhwat branches', () => {
      const mockBranchAEmployees = [
        { id: 'emp-1', institution_id: 'inst-ikhwan', employment_status: 'permanent' },
        { id: 'emp-2', institution_id: 'inst-ikhwan', employment_status: 'contract' },
        { id: 'emp-3', institution_id: 'inst-ikhwan', employment_status: 'resigned' }, // Excluded
      ];

      const mockBranchBEmployees = [
        { id: 'emp-4', institution_id: 'inst-akhwat', employment_status: 'permanent' },
        { id: 'emp-5', institution_id: 'inst-akhwat', employment_status: 'probation' },
      ];

      const allEmps = [...mockBranchAEmployees, ...mockBranchBEmployees];
      const activeEmps = allEmps.filter((e) => e.employment_status !== 'resigned');

      const ikhwanCount = activeEmps.filter((e) => e.institution_id === 'inst-ikhwan').length;
      const akhwatCount = activeEmps.filter((e) => e.institution_id === 'inst-akhwat').length;

      expect(activeEmps.length).toBe(4);
      expect(ikhwanCount).toBe(2);
      expect(akhwatCount).toBe(2);

      const metrics: PembinaDashboardMetrics = {
        totalEmployees: activeEmps.length,
        ikhwanCount,
        akhwatCount,
        activeContractsCount: 4,
        expiringContractsCount: 1,
        pendingLeaveApprovals: 2,
        verifiedDocumentsCount: 14,
        pendingDocumentsCount: 3,
        latestPayrollPeriod: 'Syawwal 1447 H',
        totalMonthlyPayrollNet: 18500000,
        recentAuditCount: 28,
      };

      expect(metrics.totalEmployees).toBe(4);
      expect(metrics.ikhwanCount + metrics.akhwatCount).toBe(metrics.totalEmployees);
      expect(metrics.totalMonthlyPayrollNet).toBeGreaterThan(0);
    });
  });

  describe('HR Dashboard (Compliance, Expiry, and Approval Queue)', () => {
    it('categorizes expiring contracts into 1, 2, and 3 month reminder buckets', () => {
      const today = new Date('2026-10-22T00:00:00Z');

      const contracts = [
        { id: 'c1', end_date: '2026-11-10', status: 'active' }, // ~19 days (< 30 days -> bucket 1)
        { id: 'c2', end_date: '2026-12-15', status: 'active' }, // ~54 days (30-60 days -> bucket 2)
        { id: 'c3', end_date: '2027-01-10', status: 'active' }, // ~80 days (60-90 days -> bucket 3)
        { id: 'c4', end_date: '2027-06-01', status: 'active' }, // > 90 days (not expiring soon)
      ];

      const d1 = new Date(today);
      d1.setDate(d1.getDate() + 30);
      const d2 = new Date(today);
      d2.setDate(d2.getDate() + 60);
      const d3 = new Date(today);
      d3.setDate(d3.getDate() + 90);

      let b1 = 0;
      let b2 = 0;
      let b3 = 0;

      contracts.forEach((c) => {
        const end = new Date(c.end_date);
        if (end >= today && end <= d1) b1++;
        else if (end > d1 && end <= d2) b2++;
        else if (end > d2 && end <= d3) b3++;
      });

      expect(b1).toBe(1);
      expect(b2).toBe(1);
      expect(b3).toBe(1);

      const hrMetrics: HRDashboardMetrics = {
        totalEmployees: 40,
        incompleteDataCount: 3,
        pendingDocumentVerifications: 5,
        expiredDocumentsCount: 2,
        expiringContracts1Month: b1,
        expiringContracts2Months: b2,
        expiringContracts3Months: b3,
        pendingLeaveApprovals: 4,
        resignedThisYear: 1,
      };

      expect(hrMetrics.expiringContracts1Month).toBe(1);
      expect(hrMetrics.incompleteDataCount).toBe(3);
    });

    it('identifies incomplete employee profiles (missing NIK or Bank Account)', () => {
      const employees = [
        { id: 'e1', full_name: 'A', nik: '3201012345670001', bank_account_no: '123456' }, // Complete
        { id: 'e2', full_name: 'B', nik: null, bank_account_no: '123456' }, // Incomplete (no NIK)
        { id: 'e3', full_name: 'C', nik: '3201012345670002', bank_account_no: null }, // Incomplete (no Bank)
        { id: 'e4', full_name: 'D', nik: null, bank_account_no: null }, // Incomplete (both missing)
      ];

      const incomplete = employees.filter((e) => !e.nik || !e.bank_account_no);
      expect(incomplete.length).toBe(3);
    });
  });

  describe('Payroll Dashboard Indicators', () => {
    it('aggregates Hijri period financial disbursement figures and lock status', () => {
      const paychecks = [
        { paycheck_no: 'P1', gross: 4500000, deductions: 250000, net: 4250000, status: 'locked' },
        { paycheck_no: 'P2', gross: 5000000, deductions: 300000, net: 4700000, status: 'locked' },
        { paycheck_no: 'P3', gross: 3500000, deductions: 100000, net: 3400000, status: 'published' },
        { paycheck_no: 'P4', gross: 4000000, deductions: 200000, net: 3800000, status: 'reissued' },
      ];

      const totalGross = paychecks.reduce((s, p) => s + p.gross, 0);
      const totalDeductions = paychecks.reduce((s, p) => s + p.deductions, 0);
      const totalNet = paychecks.reduce((s, p) => s + p.net, 0);

      const lockedCount = paychecks.filter((p) => p.status === 'locked').length;
      const reissuedCount = paychecks.filter((p) => p.status === 'reissued').length;

      const payrollMetrics: PayrollDashboardMetrics = {
        activePeriodName: 'Syawwal 1447 H',
        activePeriodCode: 'HP-1447-10',
        periodStatus: 'published',
        totalGross,
        totalDeductions,
        totalNet,
        paychecksCount: paychecks.length,
        lockedPaychecksCount: lockedCount,
        reissuedPaychecksCount: reissuedCount,
        stagedImportsCount: 1,
      };

      expect(payrollMetrics.totalGross).toBe(17000000);
      expect(payrollMetrics.totalDeductions).toBe(850000);
      expect(payrollMetrics.totalNet).toBe(16150000);
      expect(payrollMetrics.lockedPaychecksCount).toBe(2);
      expect(payrollMetrics.reissuedPaychecksCount).toBe(1);
    });
  });

  describe('Leader / Division Head Dashboard Indicators', () => {
    it('counts team subordinates and active leaves on current date', () => {
      const teamAssignments = [
        { employee_id: 'e1', unit_id: 'unit-tahfidz' },
        { employee_id: 'e2', unit_id: 'unit-tahfidz' },
        { employee_id: 'e3', unit_id: 'unit-tahfidz' },
      ];

      const today = '2026-10-22';
      const leaves = [
        { employee_id: 'e1', start_date: '2026-10-20', end_date: '2026-10-23', status: 'approved' }, // On leave today
        { employee_id: 'e2', start_date: '2026-10-25', end_date: '2026-10-27', status: 'approved' }, // Future
        { employee_id: 'e3', start_date: '2026-10-20', end_date: '2026-10-22', status: 'rejected' }, // Rejected
      ];

      const onLeaveToday = leaves.filter(
        (l) => l.status === 'approved' && l.start_date <= today && l.end_date >= today
      );

      const leaderMetrics: LeaderDashboardMetrics = {
        subordinatesCount: teamAssignments.length,
        pendingTeamApprovals: 2,
        onLeaveTodayCount: onLeaveToday.length,
        expiringTeamContractsCount: 1,
      };

      expect(leaderMetrics.subordinatesCount).toBe(3);
      expect(leaderMetrics.onLeaveTodayCount).toBe(1);
    });
  });

  describe('Employee Self Dashboard Indicators', () => {
    it('calculates profile completeness percentage accurately based on presence of key records', () => {
      function calculateProfileScore(emp: {
        hasAccount: boolean;
        nik?: string | null;
        bankAccount?: string | null;
        phone?: string | null;
        hasEmergencyContact?: boolean;
      }): number {
        let score = 40; // Base account score
        if (emp.nik) score += 15;
        if (emp.bankAccount) score += 15;
        if (emp.phone) score += 15;
        if (emp.hasEmergencyContact) score += 15;
        return Math.min(100, score);
      }

      // Minimal profile
      expect(calculateProfileScore({ hasAccount: true })).toBe(40);

      // Partial profile
      expect(
        calculateProfileScore({
          hasAccount: true,
          nik: '3201012345670001',
          phone: '08123456789',
        })
      ).toBe(70);

      // Complete profile
      expect(
        calculateProfileScore({
          hasAccount: true,
          nik: '3201012345670001',
          bankAccount: '7123456789',
          phone: '08123456789',
          hasEmergencyContact: true,
        })
      ).toBe(100);
    });
  });
});
