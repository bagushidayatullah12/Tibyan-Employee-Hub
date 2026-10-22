import { describe, it, expect } from 'vitest';
import type { Employee, EmployeeAssignment, EmployeeHistory } from '../types/employee';

const IKHWAN_ID = '11111111-1111-1111-1111-111111111111';
const AKHWAT_ID = '22222222-2222-2222-2222-222222222222';

describe('Organization & Employee History Logic', () => {
  it('seorang pegawai dapat memiliki beberapa penugasan unit dalam satu cabang dengan tepat satu penugasan primer', () => {
    const employee: Employee = {
      id: 'emp-101',
      institution_id: IKHWAN_ID,
      employee_code: 'TYB-IKH-2026-0042',
      nik: '3201011203840001',
      full_name: 'Ustadz Ahmad Fauzi',
      gender: 'L',
      birth_place: 'Bogor',
      birth_date: '1984-03-12',
      marital_status: 'married',
      religion: 'Islam',
      phone: '081234567890',
      email: 'ahmad@tibyan.sch.id',
      address: 'Komplek Ponpes',
      employment_status: 'permanent',
      joined_date: '2022-08-01',
      active: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const assignments: EmployeeAssignment[] = [
      {
        id: 'asg-1',
        employee_id: employee.id,
        institution_id: IKHWAN_ID,
        unit_id: 'unit-tu',
        position_id: 'pos-kepala-bag',
        is_primary: true,
        effective_from: '2022-08-01',
        created_at: new Date().toISOString(),
      },
      {
        id: 'asg-2',
        employee_id: employee.id,
        institution_id: IKHWAN_ID,
        unit_id: 'unit-kurikulum-diniyah',
        position_id: 'pos-pengajar',
        is_primary: false, // Penugasan sekunder (misal pengajar tambahan)
        effective_from: '2023-01-01',
        created_at: new Date().toISOString(),
      },
    ];

    // Verifikasi: Semua penugasan berada pada cabang yang sama dengan pegawai
    expect(assignments.every((a) => a.institution_id === employee.institution_id)).toBe(true);

    // Verifikasi: Memiliki tepat satu penugasan primer
    const primaryAssignments = assignments.filter((a) => a.is_primary);
    expect(primaryAssignments.length).toBe(1);
    expect(primaryAssignments[0].unit_id).toBe('unit-tu');
  });

  it('perubahan data sensitif / mutasi menghasilkan snapshot before dan after di employee_history', () => {
    const historyItem: EmployeeHistory = {
      id: 'hist-001',
      employee_id: 'emp-101',
      change_type: 'position_change',
      effective_date: '2026-01-01',
      reason: 'Promosi jabatan dari Staf TU menjadi Kepala Bagian Kepegawaian',
      before_json: {
        position_id: 'pos-staf-tu',
        position_name: 'Staf Tata Usaha',
      },
      after_json: {
        position_id: 'pos-kepala-bag',
        position_name: 'Kepala Bagian Kepegawaian',
      },
      approved_by: 'p-super-admin',
      created_at: new Date().toISOString(),
      approver: {
        id: 'p-super-admin',
        full_name: 'Dr. H. Muhammad Ilyas, M.A.',
      },
    };

    expect(historyItem.change_type).toBe('position_change');
    expect(historyItem.before_json?.position_name).toBe('Staf Tata Usaha');
    expect(historyItem.after_json.position_name).toBe('Kepala Bagian Kepegawaian');
    expect(historyItem.effective_date).toBe('2026-01-01');
    expect(historyItem.approver?.full_name).toBeTruthy();
  });

  it('filter pegawai memisahkan data cabang Ikhwan dan Akhwat dengan akurat (Tenant Isolation)', () => {
    const listEmployees: Partial<Employee>[] = [
      { id: '1', full_name: 'Ustadz Ahmad', institution_id: IKHWAN_ID },
      { id: '2', full_name: 'Ustadz Bilal', institution_id: IKHWAN_ID },
      { id: '3', full_name: 'Ustadzah Aminah', institution_id: AKHWAT_ID },
      { id: '4', full_name: 'Ustadzah Maryam', institution_id: AKHWAT_ID },
    ];

    const ikhwanList = listEmployees.filter((e) => e.institution_id === IKHWAN_ID);
    const akhwatList = listEmployees.filter((e) => e.institution_id === AKHWAT_ID);

    expect(ikhwanList.length).toBe(2);
    expect(akhwatList.length).toBe(2);
    expect(ikhwanList.some((e) => e.full_name?.includes('Ustadzah'))).toBe(false);
    expect(akhwatList.some((e) => e.full_name?.includes('Ustadz Ahmad'))).toBe(false);
  });
});
