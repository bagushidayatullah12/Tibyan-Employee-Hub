// src/test/employeeNameFormat.test.ts
import { describe, it, expect } from 'vitest';
import { formatEmployeeNameWithTitles, extractBaseEmployeeName } from '../utils/employeeNameFormat';

describe('formatEmployeeNameWithTitles', () => {
  it('formats name when titles are stored in separate fields (like SUHENDRI case)', () => {
    const emp = {
      full_name: 'SUHENDRI',
      title_prefix: null,
      title_suffix: 'S.Pd.I, M.Sos.',
    };
    expect(formatEmployeeNameWithTitles(emp)).toBe('SUHENDRI, S.Pd.I, M.Sos.');
  });

  it('prevents duplicate suffix if full_name already includes title_suffix (seed data case)', () => {
    const emp = {
      full_name: 'SUHENDRI, S.Pd.I, M.Sos.',
      title_prefix: null,
      title_suffix: 'S.Pd.I, M.Sos.',
    };
    expect(formatEmployeeNameWithTitles(emp)).toBe('SUHENDRI, S.Pd.I, M.Sos.');
  });

  it('formats prefix and suffix together properly', () => {
    const emp = {
      full_name: 'MUHAMMAD ILYAS',
      title_prefix: 'Dr.',
      title_suffix: 'M.A.',
    };
    expect(formatEmployeeNameWithTitles(emp)).toBe('Dr. MUHAMMAD ILYAS, M.A.');
  });

  it('does not duplicate prefix if already present in full_name', () => {
    const emp = {
      full_name: 'Dr. MUHAMMAD ILYAS',
      title_prefix: 'Dr.',
      title_suffix: 'M.A.',
    };
    expect(formatEmployeeNameWithTitles(emp)).toBe('Dr. MUHAMMAD ILYAS, M.A.');
  });

  it('handles partial suffix gracefully without duplicate degrees', () => {
    const emp = {
      full_name: 'FATTAH ALISYAHPUTRA HARAHAP, S.Pd.',
      title_suffix: 'S.Pd., M.Kom.',
    };
    expect(formatEmployeeNameWithTitles(emp)).toBe('FATTAH ALISYAHPUTRA HARAHAP, S.Pd., M.Kom.');
  });

  it('returns raw full_name if neither prefix nor suffix exist', () => {
    const emp = {
      full_name: 'ALI IMRAN',
      title_prefix: null,
      title_suffix: null,
    };
    expect(formatEmployeeNameWithTitles(emp)).toBe('ALI IMRAN');
  });

  it('returns fallback if emp is null or empty', () => {
    expect(formatEmployeeNameWithTitles(null)).toBe('-');
    expect(formatEmployeeNameWithTitles(undefined, 'Tamu')).toBe('Tamu');
    expect(formatEmployeeNameWithTitles({ full_name: '' })).toBe('-');
  });

  it('supports name property as alternative to full_name', () => {
    expect(formatEmployeeNameWithTitles({ name: 'BAGUS', title_suffix: 'S.Pd.' })).toBe('BAGUS, S.Pd.');
  });
});

describe('extractBaseEmployeeName', () => {
  it('extracts base name from formatted string with prefix and suffix', () => {
    expect(extractBaseEmployeeName('Dr. MUHAMMAD ILYAS, M.A.', 'Dr.', 'M.A.')).toBe('MUHAMMAD ILYAS');
    expect(extractBaseEmployeeName('SUHENDRI, S.Pd.I, M.Sos.', null, 'S.Pd.I, M.Sos.')).toBe('SUHENDRI');
  });
});
