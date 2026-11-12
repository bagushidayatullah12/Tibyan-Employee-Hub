import { describe, it, expect } from 'vitest';
import {
  isSpEligibleForPemutihan,
  calculatePemutihanDate,
  getPemutihanDetails,
} from '../utils/pemutihanUtils';

describe('pemutihanUtils — Perhitungan Pemutihan SP 1 & SP 2 (6 Bulan)', () => {
  it('hanya mengidentifikasi SP 1 dan SP 2 sebagai sanksi yang berhak mendapat fasilitas pemutihan 6 bulan', () => {
    expect(isSpEligibleForPemutihan('sp_1')).toBe(true);
    expect(isSpEligibleForPemutihan('sp_2')).toBe(true);
    expect(isSpEligibleForPemutihan('sp_3')).toBe(false);
    expect(isSpEligibleForPemutihan('teguran_lisan')).toBe(false);
    expect(isSpEligibleForPemutihan('teguran_tertulis')).toBe(false);
    expect(isSpEligibleForPemutihan('skorsing')).toBe(false);
    expect(isSpEligibleForPemutihan('phk')).toBe(false);
    expect(isSpEligibleForPemutihan(undefined)).toBe(false);
  });

  it('menghitung tanggal pemutihan tepat 6 bulan setelah tanggal penerbitan SP', () => {
    // 28 September 2026 -> 28 Maret 2027
    expect(calculatePemutihanDate('2026-09-28')).toBe('2027-03-28');

    // 10 Agustus 2026 -> 10 Februari 2027
    expect(calculatePemutihanDate('2026-08-10')).toBe('2027-02-10');

    // 1 Januari 2026 -> 1 Juli 2026
    expect(calculatePemutihanDate('2026-01-01')).toBe('2026-07-01');

    // Akhir bulan: 31 Agustus 2026 + 6 bulan = 28 Februari 2027 (Februari tidak ada tgl 31)
    expect(calculatePemutihanDate('2026-08-31')).toBe('2027-02-28');

    // 31 Maret 2026 + 6 bulan = 30 September 2026 (September ada 30 hari)
    expect(calculatePemutihanDate('2026-03-31')).toBe('2026-09-30');
  });

  it('menghitung sisa hari, bulan, dan teks hitung mundur saat SP masih aktif', () => {
    const record = {
      severity: 'sp_1' as const,
      valid_from: '2026-09-28',
      valid_until: '2027-03-28',
      violation_date: '2026-09-28',
      status: 'active' as const,
    };

    // Reference Date: 8 November 2026
    const refDate = new Date('2026-11-08T00:00:00Z');
    const result = getPemutihanDetails(record, refDate);

    expect(result.isSp).toBe(true);
    expect(result.issueDate).toBe('2026-09-28');
    expect(result.pemutihanDate).toBe('2027-03-28');
    expect(result.isExpunged).toBe(false);
    expect(result.daysRemaining).toBe(140);
    expect(result.monthsRemaining).toBe(4);
    expect(result.countdownTextId).toBe('4 bulan 20 hari lagi');
    expect(result.countdownTextAr).toContain('متبقي 4 شهر');
    expect(result.statusBadge.isExpunged).toBe(false);
    expect(result.progressPercent).toBeGreaterThan(0);
    expect(result.progressPercent).toBeLessThan(100);
  });

  it('menandai status sebagai Telah Diputihkan ketika tanggal referensi telah melewati 6 bulan', () => {
    const record = {
      severity: 'sp_2' as const,
      valid_from: '2026-08-10',
      valid_until: '2027-02-10',
      violation_date: '2026-08-10',
      status: 'active' as const,
    };

    // Reference Date: 15 Februari 2027 (5 hari setelah pemutihan tiba)
    const refDate = new Date('2027-02-15T00:00:00Z');
    const result = getPemutihanDetails(record, refDate);

    expect(result.isSp).toBe(true);
    expect(result.isExpunged).toBe(true);
    expect(result.daysRemaining).toBe(0);
    expect(result.progressPercent).toBe(100);
    expect(result.countdownTextId).toBe('Telah Diputihkan (Masa SP 6 Bulan Selesai)');
    expect(result.statusBadge.labelId).toBe('Telah Diputihkan');
    expect(result.statusBadge.isExpunged).toBe(true);
  });

  it('menandai status sebagai Telah Diputihkan jika status record secara eksplisit "resolved"', () => {
    const record = {
      severity: 'sp_1' as const,
      valid_from: '2026-09-28',
      valid_until: '2027-03-28',
      violation_date: '2026-09-28',
      status: 'resolved' as const,
    };

    // Even if today is still in 2026
    const refDate = new Date('2026-10-15T00:00:00Z');
    const result = getPemutihanDetails(record, refDate);

    expect(result.isExpunged).toBe(true);
    expect(result.statusBadge.labelId).toBe('Telah Diputihkan');
  });

  it('mengembalikan status fallback yang aman untuk sanksi non-SP seperti teguran lisan', () => {
    const record = {
      severity: 'teguran_lisan' as const,
      valid_from: '2026-10-15',
      valid_until: '2026-11-15',
      violation_date: '2026-10-15',
      status: 'resolved' as const,
    };

    const result = getPemutihanDetails(record);
    expect(result.isSp).toBe(false);
    expect(result.countdownTextId).toBe('-');
  });
});
