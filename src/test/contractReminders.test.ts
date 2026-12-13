import { describe, it, expect, beforeEach } from 'vitest';
import {
  calculateContractExpiry,
  formatContractStatus,
} from '../utils/contractReminders';
import {
  contractService,
  getStoredContracts,
  _seedTestContracts,
  LOCAL_CONTRACTS_STORAGE_KEY,
} from '../modules/contracts/contractService';
import { getStoredEmployees, STORAGE_EMPLOYEES_KEY } from '../modules/employees/initialEmployees';

describe('Contract Reminders & Expiry Calculation', () => {
  beforeEach(() => {
    localStorage.removeItem(LOCAL_CONTRACTS_STORAGE_KEY);
    localStorage.removeItem(STORAGE_EMPLOYEES_KEY);
  });
  const fixedReferenceDate = new Date('2026-10-22T00:00:00Z');

  it('marks permanent contracts (PKWTT without end date) as safe', () => {
    const result = calculateContractExpiry(null, fixedReferenceDate);
    expect(result.urgency).toBe('safe');
    expect(result.daysRemaining).toBeNull();
    expect(result.isExpiringSoon).toBe(false);
    expect(result.isExpired).toBe(false);
  });

  it('triggers 3-month reminder (warning_3mo) when contract expires in 61 to 90 days', () => {
    // 2026-10-22 + 75 days = ~2027-01-05
    const endDate = new Date(fixedReferenceDate.getTime() + 75 * 24 * 60 * 60 * 1000).toISOString();
    const result = calculateContractExpiry(endDate, fixedReferenceDate);

    expect(result.urgency).toBe('warning_3mo');
    expect(result.milestone).toBe('3mo');
    expect(result.isExpiringSoon).toBe(true);
    expect(result.isExpired).toBe(false);
    expect(result.daysRemaining).toBe(75);
  });

  it('triggers 2-month reminder (warning_2mo) when contract expires in 31 to 60 days', () => {
    // 2026-10-22 + 45 days
    const endDate = new Date(fixedReferenceDate.getTime() + 45 * 24 * 60 * 60 * 1000).toISOString();
    const result = calculateContractExpiry(endDate, fixedReferenceDate);

    expect(result.urgency).toBe('warning_2mo');
    expect(result.milestone).toBe('2mo');
    expect(result.isExpiringSoon).toBe(true);
    expect(result.daysRemaining).toBe(45);
  });

  it('triggers 1-month critical reminder (urgent_1mo) when contract expires in 30 days or less', () => {
    // 2026-10-22 + 15 days
    const endDate = new Date(fixedReferenceDate.getTime() + 15 * 24 * 60 * 60 * 1000).toISOString();
    const result = calculateContractExpiry(endDate, fixedReferenceDate);

    expect(result.urgency).toBe('urgent_1mo');
    expect(result.milestone).toBe('1mo');
    expect(result.isExpiringSoon).toBe(true);
    expect(result.daysRemaining).toBe(15);
  });

  it('flags contracts past their end date as expired', () => {
    // 2026-10-22 - 10 days
    const endDate = new Date(fixedReferenceDate.getTime() - 10 * 24 * 60 * 60 * 1000).toISOString();
    const result = calculateContractExpiry(endDate, fixedReferenceDate);

    expect(result.urgency).toBe('expired');
    expect(result.milestone).toBe('expired');
    expect(result.isExpired).toBe(true);
    expect(result.daysRemaining).toBeLessThan(0);
  });

  it('properly formats status badge and bilingual label for critical reminder', () => {
    const format = formatContractStatus('active', 'urgent_1mo');
    expect(format.labelId).toContain('1 Bulan');
    expect(format.labelAr).toContain('شهر واحد');
    expect(format.badgeClass).toContain('text-rose-700');
    expect(format.badgeClass).toContain('bg-transparent');
  });

  it('properly formats status badge for renewed contract', () => {
    const format = formatContractStatus('renewed');
    expect(format.labelId).toBe('Diperpanjang');
    expect(format.badgeClass).toContain('text-primary');
  });

  it('edits an existing employment contract via contractService.updateContract and persists changes', async () => {
    _seedTestContracts();
    const contracts = getStoredContracts();
    expect(contracts.length).toBeGreaterThan(0);

    const target = contracts[0];
    const updated = await contractService.updateContract(target.id, {
      contract_no: 'SK/EDIT/2026/999',
      contract_type: 'pkwt',
      start_date: '2026-01-01',
      end_date: '2027-01-01',
      effective_date: '2026-01-01',
      status: 'renewed',
      salary_rate: 4750000,
      notes: 'Diperbarui melalui fitur Edit Kontrak Kerja HR',
    });

    expect(updated.contract_no).toBe('SK/EDIT/2026/999');
    expect(updated.contract_type).toBe('pkwt');
    expect(updated.start_date).toBe('2026-01-01');
    expect(updated.end_date).toBe('2027-01-01');
    expect(updated.status).toBe('renewed');
    expect(updated.salary_rate).toBe(4750000);
    expect(updated.notes).toBe('Diperbarui melalui fitur Edit Kontrak Kerja HR');

    // Verify persistence in localStorage
    const reloaded = getStoredContracts().find((c) => c.id === target.id);
    expect(reloaded?.contract_no).toBe('SK/EDIT/2026/999');
    expect(reloaded?.status).toBe('renewed');

    // Verify employee SK number & employment status synced
    const syncedEmp = getStoredEmployees().find((e) => e.id === target.employee_id);
    expect(syncedEmp?.sk_number).toBe('SK/EDIT/2026/999');
    expect(syncedEmp?.employment_status).toBe('contract');
  });

  it('clears end_date automatically when contract_type is edited to pkwtt', async () => {
    _seedTestContracts();
    const contracts = getStoredContracts();
    const target = contracts[0];

    const updated = await contractService.updateContract(target.id, {
      contract_type: 'pkwtt',
      start_date: '2025-07-01',
      end_date: '2026-07-01',
    });

    expect(updated.contract_type).toBe('pkwtt');
    expect(updated.end_date).toBeNull();
    expect(updated.days_remaining).toBeNull();
  });
});
