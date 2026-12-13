import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { payrollService } from '../modules/payroll/payrollService';
import { AdminPayrollPage } from '../pages/admin/AdminPayrollPage';
import { useAuthStore } from '../stores/useAuthStore';
import type { Paycheck, PayrollPeriod } from '../types/payroll';

vi.mock('../lib/supabase', () => ({
  isSupabaseConfigured: () => false,
  hasAuthenticatedSupabaseSession: () => false,
  supabase: {
    from: vi.fn(),
    rpc: vi.fn(),
  },
}));

vi.mock('../modules/employees/employeeService', () => ({
  employeeService: {
    getEmployees: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock('../stores/useNativeModalStore', () => ({
  showNativeConfirm: vi.fn().mockResolvedValue(true),
}));

const IKHWAN_INST_ID = '11111111-1111-1111-1111-111111111111';
const AKHWAT_INST_ID = '22222222-2222-2222-2222-222222222222';

function seedAuthStore() {
  const ikhwanInst = {
    id: IKHWAN_INST_ID,
    name: 'Ponpes At Tibyan Ikhwan',
    slug: 'ikhwan',
    branch_type: 'ikhwan' as const,
    active: true,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  };
  const akhwatInst = {
    id: AKHWAT_INST_ID,
    name: 'Ponpes At Tibyan Akhwat',
    slug: 'akhwat',
    branch_type: 'akhwat' as const,
    active: true,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  };

  useAuthStore.setState({
    profile: {
      id: 'profile-superadmin-test',
      auth_user_id: 'auth-superadmin-test',
      full_name: 'Admin Pengujian',
      email: 'admin.test@attibyan.sch.id',
      institution_id: IKHWAN_INST_ID,
      status: 'active',
      preferred_language: 'id',
      preferred_theme: 'light',
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    },
    activeInstitution: ikhwanInst,
    institutions: [ikhwanInst, akhwatInst],
  });
}

describe('Payroll Period Cleanup, Safe Deletion & Clear AdminPayrollPage UX', () => {
  beforeEach(() => {
    localStorage.clear();
    seedAuthStore();
  });

  it('never fabricates phantom fallback periods when empty and scrubs legacy dddd1111/dddd2222 cache', async () => {
    localStorage.setItem(
      'tibyan_local_payroll_periods_v1',
      JSON.stringify([
        {
          id: 'dddd1111-1111-1111-1111-111111111111',
          institution_id: IKHWAN_INST_ID,
          period_code: '1447-11-IKH',
          hijri_month: 11,
          hijri_month_name: "Dzulqa'dah",
          hijri_year: 1447,
          gregorian_start: '2026-04-18',
          gregorian_end: '2026-05-17',
          status: 'open',
          created_at: '2026-04-18T00:00:00Z',
        },
      ])
    );

    const periods = await payrollService.getPayrollPeriods(IKHWAN_INST_ID);
    expect(periods).toEqual([]);
  });

  it('supports creating, duplicate-checking, and safely deleting empty periods while blocking periods with paychecks', async () => {
    const created = await payrollService.createPayrollPeriod({
      institution_id: IKHWAN_INST_ID,
      hijri_month: 10,
      hijri_month_name: 'Syawwal',
      hijri_year: 1447,
      gregorian_start: '2026-04-01',
      gregorian_end: '2026-04-30',
    });

    expect(created.period_code).toBe('HP-1447-10');

    // Duplicate same month/year in same branch must be rejected
    await expect(
      payrollService.createPayrollPeriod({
        institution_id: IKHWAN_INST_ID,
        hijri_month: 10,
        hijri_month_name: 'Syawwal',
        hijri_year: 1447,
        gregorian_start: '2026-04-01',
        gregorian_end: '2026-04-30',
      })
    ).rejects.toThrow(/sudah ada/);

    // Deleting an empty period succeeds cleanly
    await payrollService.deletePayrollPeriod(created.id);
    const afterDelete = await payrollService.getPayrollPeriods(IKHWAN_INST_ID);
    expect(afterDelete).toHaveLength(0);

    // Period with issued paychecks must be protected from deletion
    const protectedPeriod = await payrollService.createPayrollPeriod({
      institution_id: IKHWAN_INST_ID,
      hijri_month: 11,
      hijri_month_name: "Dzulqa'dah",
      hijri_year: 1447,
      gregorian_start: '2026-05-01',
      gregorian_end: '2026-05-30',
    });

    const samplePaycheck: Paycheck = {
      id: 'pc-test-protect-1',
      employee_id: 'emp-syn-1',
      institution_id: IKHWAN_INST_ID,
      period_id: protectedPeriod.id,
      paycheck_no: 'SLIP/IKHWAN/144711/0001-TEST',
      gross: 3000000,
      deductions: 0,
      net: 3000000,
      status: 'published',
      published_at: '2026-05-01T00:00:00Z',
      created_at: '2026-05-01T00:00:00Z',
    };
    localStorage.setItem('tibyan_local_paychecks_v1', JSON.stringify([samplePaycheck]));

    await expect(payrollService.deletePayrollPeriod(protectedPeriod.id)).rejects.toThrow(
      /sudah memiliki 1 slip gaji/
    );
  });

  it('renders a clear 3-step Empty State without confusing "Periode Aktif Terpilih" or dead Lock button when 0 periods exist', async () => {
    render(<AdminPayrollPage />);

    await waitFor(() => {
      expect(
        screen.getByText(/Belum Ada Bulan Penggajian untuk Ponpes At Tibyan Ikhwan/i)
      ).toBeTruthy();
    });

    expect(screen.queryByText(/Periode Aktif Terpilih/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /Kunci Periode/i })).toBeNull();
    expect(screen.getByRole('button', { name: /Buat Bulan Gaji Pertama/i })).toBeTruthy();
  });

  it('truthfully labels empty periods as Draft, enables Hapus Periode, hides dead Kunci Periode, and deletes cleanly', async () => {
    // Even if a legacy period had status 'published' with 0 slips, UI must NOT falsely show "Terbit" and MUST allow deleting it
    const emptySeedLikePeriod: PayrollPeriod = {
      id: 'period-1447-10-empty',
      institution_id: IKHWAN_INST_ID,
      period_code: '1447-10-IKH',
      hijri_month: 10,
      hijri_month_name: 'Syawwal',
      hijri_year: 1447,
      gregorian_start: '2026-04-01',
      gregorian_end: '2026-04-30',
      status: 'published',
      created_at: '2026-04-01T00:00:00Z',
    };
    localStorage.setItem(
      'tibyan_local_payroll_periods_v1',
      JSON.stringify([emptySeedLikePeriod])
    );

    render(<AdminPayrollPage />);

    await waitFor(() => {
      expect(screen.getByText('Bulan Penggajian (Periode Hijriah)')).toBeTruthy();
      expect(screen.getByText('Draft — Belum Ada Slip')).toBeTruthy();
    });

    // Dead Kunci Periode button must be hidden when 0 slips exist
    expect(screen.queryByRole('button', { name: /Kunci Periode/i })).toBeNull();

    // Hapus Periode button must be visible & enabled
    const deleteBtn = screen.getByRole('button', { name: /Hapus Periode/i }) as HTMLButtonElement;
    expect(deleteBtn.disabled).toBe(false);

    // Clicking Hapus Periode removes the empty period and transitions cleanly to Empty State
    fireEvent.click(deleteBtn);

    await waitFor(() => {
      expect(
        screen.getByText(/Belum Ada Bulan Penggajian untuk Ponpes At Tibyan Ikhwan/i)
      ).toBeTruthy();
      expect(screen.getByText(/berhasil dihapus/i)).toBeTruthy();
    });
  });

  it('disables Hapus Periode and shows Kunci Periode when paychecks already exist in the selected period', async () => {
    const activePeriod: PayrollPeriod = {
      id: 'period-1447-10-with-slips',
      institution_id: IKHWAN_INST_ID,
      period_code: 'HP-1447-10',
      hijri_month: 10,
      hijri_month_name: 'Syawwal',
      hijri_year: 1447,
      gregorian_start: '2026-04-01',
      gregorian_end: '2026-04-30',
      status: 'published',
      created_at: '2026-04-01T00:00:00Z',
    };
    const issuedPaycheck: Paycheck = {
      id: 'pc-ui-1',
      employee_id: 'emp-syn-1',
      institution_id: IKHWAN_INST_ID,
      period_id: activePeriod.id,
      paycheck_no: 'SLIP/IKHWAN/144710/0001-UI',
      gross: 4000000,
      deductions: 100000,
      net: 3900000,
      status: 'published',
      published_at: '2026-04-10T00:00:00Z',
      created_at: '2026-04-10T00:00:00Z',
      employee: {
        id: 'emp-syn-1',
        full_name: 'Ustadz Simulasi Uji',
        employee_code: 'ATB-IKH-901',
      },
    };
    localStorage.setItem('tibyan_local_payroll_periods_v1', JSON.stringify([activePeriod]));
    localStorage.setItem('tibyan_local_paychecks_v1', JSON.stringify([issuedPaycheck]));

    render(<AdminPayrollPage />);

    await waitFor(() => {
      expect(screen.getByText('Terbit (1 Slip)')).toBeTruthy();
    });

    const deleteBtn = screen.getByRole('button', { name: /Hapus Periode/i }) as HTMLButtonElement;
    expect(deleteBtn.disabled).toBe(true);

    const lockBtn = screen.getByRole('button', { name: /Kunci Periode/i }) as HTMLButtonElement;
    expect(lockBtn.disabled).toBe(false);
  });

  it('verifies Migration 061 fixes BEFORE DELETE RETURN OLD bug, purges empty seed periods, and defines delete_payroll_period RPC', () => {
    const migrationPath = path.resolve(
      __dirname,
      '../../supabase/migrations/061_payroll_period_cleanup_and_safe_delete.sql'
    );
    expect(fs.existsSync(migrationPath)).toBe(true);
    const sql = fs.readFileSync(migrationPath, 'utf-8');

    // Fixes silent BEFORE DELETE abort from Migration 039
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.trg_enforce_payroll_lock_immutability()');
    expect(sql).toContain('IF TG_OP = \'DELETE\' THEN');
    expect(sql).toContain('RETURN OLD;');

    // Protects periods with paychecks or locked status
    expect(sql).toContain('PAYROLL_PERIOD_HAS_PAYCHECKS');
    expect(sql).toContain('PAYROLL_PERIOD_LOCKED');

    // Safely purges only empty Migration 005 seed periods
    expect(sql).toContain('70000000-0000-0000-0000-000000000001');
    expect(sql).toContain('NOT EXISTS (');
    expect(sql).toContain('FROM public.paychecks pc WHERE pc.period_id = pp.id');

    // Defines SECURITY DEFINER RPC with strict permissions & audit log
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.delete_payroll_period(');
    expect(sql).toContain('PAYROLL_PERIOD_DELETE');
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.delete_payroll_period(UUID, TEXT) FROM PUBLIC, anon;');
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.delete_payroll_period(UUID, TEXT) TO authenticated, service_role;');
  });
});
