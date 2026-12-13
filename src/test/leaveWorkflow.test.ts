import { describe, it, expect } from 'vitest';
import {
  calculateLeaveDuration,
  checkLeaveOverlap,
  validateRetroactiveLeave,
  validateLeaveBalance,
  resolveApprovalChain,
  resolveEffectiveApprover,
} from '../utils/leaveWorkflowEngine';

describe('Leave & Approval Workflow Engine', () => {
  const fixedReferenceDate = new Date('2026-10-22T00:00:00Z');

  describe('calculateLeaveDuration', () => {
    it('calculates calendar days inclusive correctly', () => {
      expect(calculateLeaveDuration('2026-11-01', '2026-11-03')).toBe(3);
      expect(calculateLeaveDuration('2026-11-05', '2026-11-05')).toBe(1);
      expect(calculateLeaveDuration('2026-11-10', '2026-11-05')).toBe(0); // Invalid
    });
  });

  describe('checkLeaveOverlap', () => {
    const existing = [
      { id: 'l1', start_date: '2026-11-05', end_date: '2026-11-07', status: 'approved' },
      { id: 'l2', start_date: '2026-11-15', end_date: '2026-11-18', status: 'in_review' },
      { id: 'l3', start_date: '2026-11-20', end_date: '2026-11-22', status: 'rejected' }, // rejected
      { id: 'l4', start_date: '2026-11-25', end_date: '2026-11-26', status: 'cancelled' }, // cancelled
    ];

    it('detects overlap when new request falls within existing active leave', () => {
      // 6 Nov falls inside 5-7 Nov
      expect(checkLeaveOverlap('2026-11-06', '2026-11-06', existing)).toBe(true);
    });

    it('detects overlap when new request encloses existing active leave', () => {
      // 4-8 Nov encloses 5-7 Nov
      expect(checkLeaveOverlap('2026-11-04', '2026-11-08', existing)).toBe(true);
    });

    it('allows consecutive non-overlapping dates', () => {
      // 8-10 Nov right after 5-7 Nov
      expect(checkLeaveOverlap('2026-11-08', '2026-11-10', existing)).toBe(false);
      // 1-4 Nov right before 5-7 Nov
      expect(checkLeaveOverlap('2026-11-01', '2026-11-04', existing)).toBe(false);
    });

    it('ignores rejected or cancelled leaves during overlap checks', () => {
      // 20-22 Nov overlaps with l3 which is rejected
      expect(checkLeaveOverlap('2026-11-20', '2026-11-22', existing)).toBe(false);
      // 25-26 Nov overlaps with l4 which is cancelled
      expect(checkLeaveOverlap('2026-11-25', '2026-11-26', existing)).toBe(false);
    });

    it('excludes current request when editing/re-submitting', () => {
      expect(checkLeaveOverlap('2026-11-05', '2026-11-07', existing, 'l1')).toBe(false);
    });
  });

  describe('validateRetroactiveLeave', () => {
    it('accepts future and today dates normally', () => {
      const res = validateRetroactiveLeave('2026-10-25', false, 0, fixedReferenceDate);
      expect(res.valid).toBe(true);
      expect(res.isRetroactive).toBe(false);
    });

    it('rejects retroactive request when leave type disallows it', () => {
      // 2026-10-20 is 2 days before 2026-10-22
      const res = validateRetroactiveLeave('2026-10-20', false, 0, fixedReferenceDate);
      expect(res.valid).toBe(false);
      expect(res.error).toContain('tidak diperkenankan');
      expect(res.isRetroactive).toBe(true);
    });

    it('allows retroactive request within maxRetroactiveDays for medical/emergency leave', () => {
      // 2 days ago, max allowed is 3 days
      const res = validateRetroactiveLeave('2026-10-20', true, 3, fixedReferenceDate);
      expect(res.valid).toBe(true);
      expect(res.isRetroactive).toBe(true);
    });

    it('rejects retroactive request exceeding maxRetroactiveDays', () => {
      // 5 days ago (2026-10-17), max allowed is 3 days
      const res = validateRetroactiveLeave('2026-10-17', true, 3, fixedReferenceDate);
      expect(res.valid).toBe(false);
      expect(res.error).toContain('melebihi batas maksimal 3 hari kerja');
      expect(res.isRetroactive).toBe(true);
    });
  });

  describe('validateLeaveBalance', () => {
    const balance = { entitlement: 12, used: 4, pending: 2 }; // available = 12 - 4 - 2 = 6

    it('allows request when duration is within available balance', () => {
      const res = validateLeaveBalance(balance, 5);
      expect(res.valid).toBe(true);
      expect(res.remainingAvailable).toBe(6);
    });

    it('allows request when duration exactly equals available balance', () => {
      const res = validateLeaveBalance(balance, 6);
      expect(res.valid).toBe(true);
    });

    it('rejects request when duration exceeds available balance', () => {
      const res = validateLeaveBalance(balance, 7);
      expect(res.valid).toBe(false);
      expect(res.error).toContain('Saldo cuti tidak mencukupi');
    });
  });

  describe('resolveApprovalChain (Ponpes Hierarchical Tier Rules)', () => {
    it('resolves strict 4-step bottom-up flow for regular staff regardless of duration (Kepala Unit -> Kepala Divisi -> Pimpinan Pesantren -> Admin HR)', () => {
      for (const durationDays of [2, 5, 20]) {
        const steps = resolveApprovalChain({
          durationDays,
          leaveTypeCode: 'cuti_tahunan',
        });
        expect(steps.map((s) => s.approver_role)).toEqual([
          'kepala_unit',
          'kepala_divisi',
          'pimpinan_pesantren',
          'admin_hr',
        ]);
      }
    });

    it('routes Kepala Unit leave through Kepala Divisi -> Pimpinan Pesantren -> Admin HR', () => {
      const steps = resolveApprovalChain({
        applicantIsUnitHead: true,
        durationDays: 2,
        leaveTypeCode: 'cuti_tahunan',
      });
      expect(steps.map((s) => s.approver_role)).toEqual([
        'kepala_divisi',
        'pimpinan_pesantren',
        'admin_hr',
      ]);
    });

    it('routes Kepala Divisi leave through Pimpinan Pesantren -> Admin HR', () => {
      const steps = resolveApprovalChain({
        applicantIsDivisionHead: true,
        durationDays: 4,
        leaveTypeCode: 'cuti_tahunan',
      });
      expect(steps.map((s) => s.approver_role)).toEqual([
        'pimpinan_pesantren',
        'admin_hr',
      ]);
    });

    it('routes Admin HR who also serves as Kepala Unit through Kepala Divisi -> Pimpinan Pesantren -> Admin HR', () => {
      const steps = resolveApprovalChain({
        applicantIsAdminHR: true,
        applicantIsUnitHead: true,
        durationDays: 3,
        leaveTypeCode: 'cuti_tahunan',
      });
      expect(steps.map((s) => s.approver_role)).toEqual([
        'kepala_divisi',
        'pimpinan_pesantren',
        'admin_hr',
      ]);
    });

    it('routes Admin HR (non-Kepala Unit) through Pimpinan Pesantren -> Admin HR', () => {
      const steps = resolveApprovalChain({
        applicantIsAdminHR: true,
        applicantIsUnitHead: false,
        durationDays: 3,
        leaveTypeCode: 'cuti_tahunan',
      });
      expect(steps.map((s) => s.approver_role)).toEqual([
        'pimpinan_pesantren',
        'admin_hr',
      ]);
    });

    it('routes Pimpinan Pesantren / Branch Head leave through Pembina Yayasan -> Admin HR', () => {
      const steps = resolveApprovalChain({
        applicantIsBranchHead: true,
        durationDays: 5,
        leaveTypeCode: 'cuti_tahunan',
      });
      expect(steps.map((s) => s.approver_role)).toEqual([
        'pembina_yayasan',
        'admin_hr',
      ]);
    });
  });

  describe('resolveEffectiveApprover (Delegation Engine)', () => {
    const delegations = [
      {
        delegator_id: 'profile-head-01',
        delegate_id: 'profile-deputy-01',
        start_date: '2026-10-20',
        end_date: '2026-10-30',
        active: true,
      },
    ];

    it('delegates authority when target date falls inside delegation window', () => {
      const res = resolveEffectiveApprover(
        'profile-head-01',
        delegations,
        '2026-10-25'
      );
      expect(res.isDelegated).toBe(true);
      expect(res.effectiveApproverId).toBe('profile-deputy-01');
      expect(res.originalApproverId).toBe('profile-head-01');
    });

    it('reverts to original approver when target date is outside delegation window', () => {
      const res = resolveEffectiveApprover(
        'profile-head-01',
        delegations,
        '2026-11-05' // past end date
      );
      expect(res.isDelegated).toBe(false);
      expect(res.effectiveApproverId).toBe('profile-head-01');
    });

    it('maintains original approver if delegation is inactive', () => {
      const inactiveDelegations = [
        { ...delegations[0], active: false },
      ];
      const res = resolveEffectiveApprover(
        'profile-head-01',
        inactiveDelegations,
        '2026-10-25'
      );
      expect(res.isDelegated).toBe(false);
      expect(res.effectiveApproverId).toBe('profile-head-01');
    });
  });
});
