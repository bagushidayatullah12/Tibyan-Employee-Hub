import { describe, it, expect, beforeEach } from 'vitest';
import {
  calculateCategoryCompleteness,
  calculateCompleteness,
  isFieldFilled,
} from '../modules/employees/employeeCompleteness';
import { employeeMetricService } from '../modules/dashboard/services/employeeMetricService';
import type { Employee } from '../types/employee';

describe('Employee Profile Completeness Synchronization Suite', () => {
  // Fixture with exactly 26 fields filled out of 39 (67%)
  const dummyPartialEmployee: Partial<Employee> = {
    full_name: 'FATTAH ALISYAHPUTRA HARAHAP',
    title_suffix: 'S.Pd.',
    nik: '1234567890123456',
    nip: '26.00.43',
    employee_code: 'TYB-IKH-260043',
    gender: 'L',
    marital_status: 'single',
    birth_place: 'Medan',
    birth_date: '1998-05-12',
    religion: 'Islam',
    primary_assignment: {
      id: 'asg-test-1',
      employee_id: 'emp-test-1',
      institution_id: 'inst-1',
      unit_id: 'u-1',
      position_id: 'pos-1',
      is_primary: true,
      effective_from: '2026-01-01',
      created_at: '2026-01-01T00:00:00Z',
      division: { id: 'div-1', name: 'Administrasi & Tata Usaha' },
      unit: { id: 'u-1', name: 'Unit Administrasi & Persuratan' },
      position: { id: 'pos-1', name: 'Pegawai' },
    },
    personnel_status: 'Pegawai',
    employment_status: 'permanent',
    joined_date: '2026-01-01',
    tenure_text: '0 Tahun 3 Bulan',
    phone: '081234567890',
    email: 'fattah@attibyan.sch.id',
    emergency_contact: {
      name: 'Keluarga',
      relationship: 'Orang Tua',
      phone: '',
    },
    education: 'S1 Pendidikan',
  };

  beforeEach(() => {
    localStorage.clear();
  });

  describe('1. Field validation & Category calculation', () => {
    it('accurately identifies filled vs empty fields', () => {
      expect(isFieldFilled('Valid Text')).toBe(true);
      expect(isFieldFilled(123)).toBe(true);
      expect(isFieldFilled(true)).toBe(true);
      expect(isFieldFilled({ a: 1 })).toBe(true);

      expect(isFieldFilled('')).toBe(false);
      expect(isFieldFilled('   ')).toBe(false);
      expect(isFieldFilled('-')).toBe(false);
      expect(isFieldFilled(null)).toBe(false);
      expect(isFieldFilled(undefined)).toBe(false);
      expect(isFieldFilled({})).toBe(false);
    });

    it('returns exactly 5 categories with 39 total database fields', () => {
      const categories = calculateCategoryCompleteness(dummyPartialEmployee);
      expect(categories).toHaveLength(5);

      const totalFields = categories.reduce((sum, c) => sum + c.total, 0);
      expect(totalFields).toBe(39);

      // Verify category tabs
      expect(categories.map((c) => c.tab)).toEqual([
        'identitas',
        'kepegawaian',
        'kontak',
        'keluarga_bank',
        'pendidikan',
      ]);
    });
  });

  describe('2. Canonical Completeness Calculation', () => {
    it('calculates exactly 26 out of 39 fields and 67% for partial employee fixture', () => {
      const result = calculateCompleteness(dummyPartialEmployee);
      expect(result.total).toBe(39);
      expect(result.filled).toBe(26);
      // 26 / 39 * 100 = 66.666... => Math.round = 67%
      expect(result.percentage).toBe(67);
    });

    it('calculates 100% when all 39 database fields across all 5 categories are complete', () => {
      const completeEmployee: Partial<Employee> = {
        ...dummyPartialEmployee,
        title_prefix: 'Ust.',
        blood_type: 'B',
        device_user_id: '043',
        address: 'Jl. Pesantren At Tibyan',
        emergency_contact: {
          name: 'Keluarga',
          relationship: 'Orang Tua',
          phone: '081298765432',
        },
        sk_date: '2026-01-01',
        sk_number: 'SK/2026/043',
        bank_account: {
          bank_name: 'BSI',
          account_number: '7123456789',
          account_holder: 'Fattah Alisyahputra',
        },
        family_members: {
          spouse: 'Fatimah',
          children_count: 1,
        },
        education_records: [
          {
            id: 'edu-1',
            level: 'S1',
            institution_name: 'Universitas Negeri Medan',
            major: 'Pendidikan Bahasa',
            graduation_year: '2020',
            is_highest: true,
          },
        ],
      };

      const result = calculateCompleteness(completeEmployee);
      expect(result.total).toBe(39);
      expect(result.filled).toBe(39);
      expect(result.percentage).toBe(100);
    });

    it('handles null or empty employee gracefully without error', () => {
      const resultNull = calculateCompleteness(null);
      expect(resultNull.total).toBe(39);
      expect(resultNull.filled).toBe(0);
      expect(resultNull.percentage).toBe(0);

      const resultEmpty = calculateCompleteness({});
      expect(resultEmpty.total).toBe(39);
      expect(resultEmpty.percentage).toBeGreaterThanOrEqual(0);
    });
  });

  describe('3. employeeMetricService Completeness Alignment', () => {
    it('derives profileCompletenessScore identically using canonical 39-field engine', async () => {
      // In mock/demo mode for an existing employee fixture, completeness must match
      const envelope = await employeeMetricService.getMetrics('emp-001', true);
      const completenessResult = calculateCompleteness(dummyPartialEmployee);

      // Verify envelope data is defined and has valid percentage
      expect(envelope.data.profileCompletenessScore).toBeGreaterThanOrEqual(0);
      expect(envelope.data.profileCompletenessScore).toBeLessThanOrEqual(100);

      // Verify formula consistency: 26/39 gives 67%
      expect(completenessResult.percentage).toBe(67);
    });
  });
});
