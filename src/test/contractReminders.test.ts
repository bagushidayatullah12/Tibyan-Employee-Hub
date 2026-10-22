import { describe, it, expect } from 'vitest';
import {
  calculateContractExpiry,
  formatContractStatus,
} from '../utils/contractReminders';

describe('Contract Reminders & Expiry Calculation', () => {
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
    expect(format.badgeClass).toContain('animate-pulse');
  });

  it('properly formats status badge for renewed contract', () => {
    const format = formatContractStatus('renewed');
    expect(format.labelId).toBe('Diperpanjang');
    expect(format.badgeClass).toContain('text-primary');
  });
});
