import { describe, it, expect } from 'vitest';
import type { Paycheck, PaycheckItemRow } from '../types/payroll';
import type { RoleCode, ScopeType } from '../types/auth';
import { payrollService } from '../modules/payroll/payrollService';
import { employeeService } from '../modules/employees/employeeService';

interface TestUserProfile {
  id: string;
  auth_user_id: string;
  employee_id?: string;
  institution_id?: string;
  full_name: string;
}

interface TestRoleAssignment {
  id: string;
  profile_id: string;
  role_code: RoleCode;
  scope_type: ScopeType;
  institution_id?: string;
}

describe('Paycheck Lifecycle, Lock, Cancel/Reissue, and Scope Access', () => {
  // Synthetic Test Personas (NO REAL DATA)
  const superAdminProfile: TestUserProfile = {
    id: 'profile-superadmin-01',
    auth_user_id: 'auth-user-superadmin',
    full_name: 'Admin Utama Yayasan',
  };

  const adminPayrollIkhwan: TestUserProfile = {
    id: 'profile-payroll-ikhwan',
    auth_user_id: 'auth-user-payroll-ikhwan',
    institution_id: '11111111-1111-1111-1111-111111111111',
    full_name: 'Admin Keuangan Ikhwan',
  };

  const employeeIkhwanA: TestUserProfile = {
    id: 'profile-emp-ikhwan-a',
    auth_user_id: 'auth-user-emp-a',
    employee_id: 'emp-uuid-ikhwan-a',
    institution_id: '11111111-1111-1111-1111-111111111111',
    full_name: 'Ustadz Ahmad Fauzi',
  };

  const employeeAkhwatB: TestUserProfile = {
    id: 'profile-emp-akhwat-b',
    auth_user_id: 'auth-user-emp-b',
    employee_id: 'emp-uuid-akhwat-b',
    institution_id: '22222222-2222-2222-2222-222222222222',
    full_name: 'Ustadzah Fatimah',
  };

  const roleAssignments: TestRoleAssignment[] = [
    {
      id: 'ra-01',
      profile_id: superAdminProfile.id,
      role_code: 'super_admin',
      scope_type: 'global',
    },
    {
      id: 'ra-02',
      profile_id: adminPayrollIkhwan.id,
      role_code: 'admin_payroll',
      scope_type: 'institution',
      institution_id: '11111111-1111-1111-1111-111111111111',
    },
    {
      id: 'ra-03',
      profile_id: employeeIkhwanA.id,
      role_code: 'pegawai',
      scope_type: 'institution',
      institution_id: '11111111-1111-1111-1111-111111111111',
    },
    {
      id: 'ra-04',
      profile_id: employeeAkhwatB.id,
      role_code: 'pegawai',
      scope_type: 'institution',
      institution_id: '22222222-2222-2222-2222-222222222222',
    },
  ];

  // Mock Paychecks
  const paycheckIkhwanPublished: Paycheck = {
    id: 'paycheck-ikhwan-001',
    employee_id: 'emp-uuid-ikhwan-a',
    institution_id: '11111111-1111-1111-1111-111111111111',
    period_id: 'period-syawwal-1447',
    paycheck_no: 'SLIP/IKHWAN/144710/0001-A1B2',
    gross: 4500000,
    deductions: 250000,
    net: 4250000,
    status: 'published',
    published_at: '2026-04-10T08:00:00Z',
    published_by: adminPayrollIkhwan.id,
    verification_hash: 'VER-ABC12345',
    created_at: '2026-04-10T08:00:00Z',
  };

  const paycheckAkhwatDraft: Paycheck = {
    id: 'paycheck-akhwat-draft-001',
    employee_id: 'emp-uuid-akhwat-b',
    institution_id: '22222222-2222-2222-2222-222222222222',
    period_id: 'period-syawwal-1447',
    paycheck_no: 'SLIP/AKHWAT/144710/0001-DRAFT',
    gross: 4000000,
    deductions: 100000,
    net: 3900000,
    status: 'draft',
    published_at: '2026-04-10T08:00:00Z',
    created_at: '2026-04-10T08:00:00Z',
  };

  /**
   * Helper simulating PostgreSQL RLS policy evaluation for paychecks SELECT
   */
  function canSelectPaycheck(actor: TestUserProfile, paycheck: Paycheck): boolean {
    const assignments = roleAssignments.filter((ra) => ra.profile_id === actor.id);

    // Super Admin: global access
    if (assignments.some((ra) => ra.role_code === 'super_admin')) {
      return true;
    }

    // Admin Payroll / Pimpinan Pesantren: branch scoped access
    const branchRole = assignments.find(
      (ra) =>
        (ra.role_code === 'admin_payroll' || ra.role_code === 'pimpinan_pesantren') &&
        ra.institution_id === paycheck.institution_id
    );
    if (branchRole) {
      return true;
    }

    // Employee: can ONLY view own paychecks AND status must be published or locked
    if (
      actor.employee_id &&
      paycheck.employee_id === actor.employee_id &&
      (paycheck.status === 'published' || paycheck.status === 'locked' || paycheck.status === 'reissued')
    ) {
      return true;
    }

    return false;
  }

  describe('Paycheck RLS and Tenant Scope Isolation', () => {
    it('allows Super Admin to view paychecks across all branches', () => {
      expect(canSelectPaycheck(superAdminProfile, paycheckIkhwanPublished)).toBe(true);
      expect(canSelectPaycheck(superAdminProfile, paycheckAkhwatDraft)).toBe(true);
    });

    it('allows Admin Payroll to access paychecks within own branch only', () => {
      expect(canSelectPaycheck(adminPayrollIkhwan, paycheckIkhwanPublished)).toBe(true);
      // Denied access to Akhwat branch paycheck
      expect(canSelectPaycheck(adminPayrollIkhwan, paycheckAkhwatDraft)).toBe(false);
    });

    it('allows employee to view own published paycheck', () => {
      expect(canSelectPaycheck(employeeIkhwanA, paycheckIkhwanPublished)).toBe(true);
    });

    it('denies employee access to another employee paycheck', () => {
      expect(canSelectPaycheck(employeeAkhwatB, paycheckIkhwanPublished)).toBe(false);
    });

    it('denies employee access to draft paychecks even if it is their own', () => {
      // Drafts are not yet published to employees
      expect(canSelectPaycheck(employeeAkhwatB, paycheckAkhwatDraft)).toBe(false);
    });
  });

  describe('Paycheck Lock Mechanism', () => {
    it('prevents direct mutation or recalculation when paycheck status is locked', () => {
      const lockedPaycheck: Paycheck = {
        ...paycheckIkhwanPublished,
        status: 'locked',
        locked_at: '2026-04-15T10:00:00Z',
      };

      // Function enforcing lock rule
      function updatePaycheckNet(pc: Paycheck, newNet: number): Paycheck {
        if (pc.status === 'locked') {
          throw new Error('Slip gaji sudah dikunci (locked). Perubahan langsung dilarang.');
        }
        return { ...pc, net: newNet };
      }

      expect(() => updatePaycheckNet(lockedPaycheck, 5000000)).toThrow(
        'Slip gaji sudah dikunci (locked). Perubahan langsung dilarang.'
      );
    });
  });

  describe('Paycheck Cancellation (Mandatory Reason)', () => {
    function cancelPaycheck(pc: Paycheck, reason: string, actorId: string): Paycheck {
      if (!reason || !reason.trim()) {
        throw new Error('Alasan pembatalan slip gaji wajib diisi.');
      }
      if (pc.status === 'cancelled') {
        throw new Error('Slip gaji sudah berstatus dibatalkan.');
      }
      return {
        ...pc,
        status: 'cancelled',
        cancel_reason: reason.trim(),
        cancelled_by: actorId,
        cancelled_at: new Date().toISOString(),
      };
    }

    it('successfully cancels a paycheck when a valid reason is provided', () => {
      const cancelled = cancelPaycheck(
        paycheckIkhwanPublished,
        'Koreksi kelebihan jam mengajar setelah verifikasi kepala unit',
        adminPayrollIkhwan.id
      );

      expect(cancelled.status).toBe('cancelled');
      expect(cancelled.cancel_reason).toBe(
        'Koreksi kelebihan jam mengajar setelah verifikasi kepala unit'
      );
      expect(cancelled.cancelled_by).toBe(adminPayrollIkhwan.id);
    });

    it('rejects cancellation when reason is empty or whitespace', () => {
      expect(() => cancelPaycheck(paycheckIkhwanPublished, '', adminPayrollIkhwan.id)).toThrow(
        'Alasan pembatalan slip gaji wajib diisi.'
      );
      expect(() => cancelPaycheck(paycheckIkhwanPublished, '   ', adminPayrollIkhwan.id)).toThrow(
        'Alasan pembatalan slip gaji wajib diisi.'
      );
    });
  });

  describe('Paycheck Reissue Mechanism', () => {
    function reissuePaycheck(
      priorPaycheck: Paycheck,
      newItems: PaycheckItemRow[],
      reason: string,
      actorId: string
    ): { cancelledPrior: Paycheck; reissued: Paycheck } {
      if (!reason || !reason.trim()) {
        throw new Error('Alasan penerbitan ulang (reissue) wajib diisi.');
      }

      // 1. Cancel prior
      const cancelledPrior: Paycheck = {
        ...priorPaycheck,
        status: 'cancelled',
        cancel_reason: `Dibatalkan untuk reissue: ${reason.trim()}`,
        cancelled_by: actorId,
        cancelled_at: new Date().toISOString(),
      };

      // 2. Calculate new totals
      const gross = newItems
        .filter((i) => !i.code.startsWith('DEDUCT'))
        .reduce((sum, item) => sum + item.amount, 0);

      const totalDeduct = newItems
        .filter((i) => i.code.startsWith('DEDUCT'))
        .reduce((sum, item) => sum + item.amount, 0);

      const net = gross - totalDeduct;
      if (net < 0) {
        throw new Error('Gaji bersih baru bernilai negatif. Reissue ditolak.');
      }

      // 3. Create reissued paycheck
      const reissued: Paycheck = {
        id: `paycheck-reissued-${Math.random().toString(36).slice(2, 6)}`,
        employee_id: priorPaycheck.employee_id,
        institution_id: priorPaycheck.institution_id,
        period_id: priorPaycheck.period_id,
        import_id: priorPaycheck.import_id,
        paycheck_no: `${priorPaycheck.paycheck_no}-R1`,
        gross,
        deductions: totalDeduct,
        net,
        status: 'published',
        reissue_of_id: priorPaycheck.id,
        published_by: actorId,
        published_at: new Date().toISOString(),
        verification_hash: 'VER-REISSUE01',
        created_at: new Date().toISOString(),
      };

      return { cancelledPrior, reissued };
    }

    it('creates a reissued paycheck referencing prior paycheck and updates totals', () => {
      const adjustedItems: PaycheckItemRow[] = [
        { code: 'BASIC_SALARY', label: 'Gaji Pokok', amount: 3500000, category: 'basic_salary' },
        { code: 'ALLOW_STRUCTURAL', label: 'Tunjangan Jabatan', amount: 500000, category: 'allowance_structural' },
        { code: 'HONOR_TEACHING', label: 'Honor Mengajar (Revisi)', amount: 800000, category: 'honor_teaching' },
        { code: 'DEDUCT_BPJS', label: 'Potongan BPJS', amount: 150000, category: 'deduction_bpjs' },
      ];

      const result = reissuePaycheck(
        paycheckIkhwanPublished,
        adjustedItems,
        'Penambahan honor jam mengajar tahfidz yang belum terinput',
        adminPayrollIkhwan.id
      );

      // Prior must be marked cancelled
      expect(result.cancelledPrior.status).toBe('cancelled');
      expect(result.cancelledPrior.cancel_reason).toContain('Dibatalkan untuk reissue');

      // Reissued paycheck
      expect(result.reissued.status).toBe('published');
      expect(result.reissued.reissue_of_id).toBe(paycheckIkhwanPublished.id);
      expect(result.reissued.paycheck_no).toBe(`${paycheckIkhwanPublished.paycheck_no}-R1`);
      expect(result.reissued.gross).toBe(4800000);
      expect(result.reissued.deductions).toBe(150000);
      expect(result.reissued.net).toBe(4650000);
    });

    it('rejects reissue if resulting net pay is negative', () => {
      const invalidItems: PaycheckItemRow[] = [
        { code: 'BASIC_SALARY', label: 'Gaji Pokok', amount: 1000000, category: 'basic_salary' },
        { code: 'DEDUCT_LOAN', label: 'Potongan Kasbon', amount: 2000000, category: 'deduction_loan' },
      ];

      expect(() =>
        reissuePaycheck(paycheckIkhwanPublished, invalidItems, 'Koreksi kasbon', adminPayrollIkhwan.id)
      ).toThrow('Gaji bersih baru bernilai negatif. Reissue ditolak.');
    });
  });

  describe('Verification & QR URL', () => {
    it('formats correct verification URL containing paycheck number and hash', () => {
      const url = `https://hub.attibyan.id/verify/paycheck/${encodeURIComponent(
        paycheckIkhwanPublished.paycheck_no
      )}?v=${paycheckIkhwanPublished.verification_hash}`;

      expect(url).toContain('/verify/paycheck/SLIP%2FIKHWAN%2F144710%2F0001-A1B2');
      expect(url).toContain('v=VER-ABC12345');
    });
  });

  describe('Payroll Data Loading Resilience (Regression for "Gagal memuat data penggajian.")', () => {
    it('loads Hijri payroll periods, branch employees, and paychecks without throwing PostgrestError', async () => {
      const instId = '11111111-1111-1111-1111-111111111111';

      const periods = await payrollService.getPayrollPeriods(instId);
      expect(Array.isArray(periods)).toBe(true);
      expect(periods.length).toBeGreaterThan(0);
      expect(periods[0].institution_id).toBe(instId);

      const employees = await employeeService.getEmployees({ institutionId: instId });
      expect(Array.isArray(employees)).toBe(true);
      expect(employees.length).toBeGreaterThan(0);

      const paychecks = await payrollService.getPaychecks({
        institutionId: instId,
        periodId: periods[0].id,
      });
      expect(Array.isArray(paychecks)).toBe(true);
    });
  });
});
