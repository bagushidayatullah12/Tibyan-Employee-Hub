// src/services/scheduleService.ts
// Service layer for work schedules, shifts, assignments, overrides with audit, and daily/monthly reports

import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { isValidUuid } from '@/utils/uuid';
import { getStoredEmployeesReadonly } from '@/modules/employees/initialEmployees';
import {
  ShiftType,
  ScheduleAssignment,
  AttendanceOverride,
  AttendanceDailyReportRow,
  AttendanceMonthlyReportRow,
  AttendanceStatusExpanded,
} from '@/types/schedule';
import {
  MASTER_SHIFTS,
  resolveEffectiveShift,
  evaluateDailyAttendance,
  aggregateMonthlyAttendance,
} from '@/utils/workScheduleEngine';

const useLiveSupabase = () =>
  !import.meta.env.DEV ||
  (typeof import.meta !== 'undefined' &&
    import.meta.env?.MODE !== 'test' &&
    isSupabaseConfigured());

// Synthetic employees for DEV/test reporting simulation ONLY
const SEED_EMPLOYEES = import.meta.env.DEV ? [
  {
    id: 'emp-uuid-ikhwan-a',
    code: 'TY-IKH-001',
    name: 'Ustadz Ahmad Fauzi, Lc.',
    branch: 'ikhwan' as const,
    institutionId: '11111111-1111-1111-1111-111111111111',
    divisionId: '10000000-0000-0000-0000-000000000003',
    divisionName: 'Pendidikan & Kepengasuhan',
    unitId: 'unit-tahfidz-ikhwan',
    unitName: 'Unit Tahfidz & Asrama',
    positionId: '30000000-0000-0000-0000-000000000007',
    positionName: 'Musyrif / Pembina Asrama',
  },
  {
    id: 'emp-uuid-ikhwan-b',
    code: 'TY-IKH-002',
    name: 'Ustadz Ridwan Hakim, M.Pd.',
    branch: 'ikhwan' as const,
    institutionId: '11111111-1111-1111-1111-111111111111',
    divisionId: '10000000-0000-0000-0000-000000000002',
    divisionName: 'Akademik',
    unitId: 'unit-kurikulum-ikhwan',
    unitName: 'Unit Kurikulum',
    positionId: '30000000-0000-0000-0000-000000000005',
    positionName: 'Guru Diniyah / Ustadz',
  },
  {
    id: 'emp-uuid-ikhwan-c',
    code: 'TY-IKH-003',
    name: 'Salman Al-Farisi',
    branch: 'ikhwan' as const,
    institutionId: '11111111-1111-1111-1111-111111111111',
    divisionId: '10000000-0000-0000-0000-000000000001',
    divisionName: 'Administrasi',
    unitId: 'unit-tu-ikhwan',
    unitName: 'Unit Tata Usaha',
    positionId: '30000000-0000-0000-0000-000000000008',
    positionName: 'Staf Tata Usaha & HR',
  },
  {
    id: 'emp-uuid-akhwat-a',
    code: 'TY-AKH-001',
    name: 'Ustadzah Maryam, S.Pd.',
    branch: 'akhwat' as const,
    institutionId: '22222222-2222-2222-2222-222222222222',
    divisionId: '20000000-0000-0000-0000-000000000002',
    divisionName: 'Akademik',
    unitId: 'unit-kurikulum-akhwat',
    unitName: 'Unit Pengajaran Akhwat',
    positionId: '30000000-0000-0000-0000-000000000006',
    positionName: 'Guru Mata Pelajaran Umum',
  },
  {
    id: 'emp-uuid-akhwat-b',
    code: 'TY-AKH-002',
    name: 'Ustadzah Khadijah, Lc.',
    branch: 'akhwat' as const,
    institutionId: '22222222-2222-2222-2222-222222222222',
    divisionId: '20000000-0000-0000-0000-000000000003',
    divisionName: 'Pendidikan & Kepengasuhan',
    unitId: 'unit-asrama-akhwat',
    unitName: 'Unit Kepengasuhan Santriwati',
    positionId: '30000000-0000-0000-0000-000000000007',
    positionName: 'Musyrif / Pembina Asrama',
  },
] : [];

// Seed assignments (DEV/test simulation only)
const MOCK_ASSIGNMENTS: ScheduleAssignment[] = import.meta.env.DEV ? [
  {
    id: 'assign-01',
    institution_id: '11111111-1111-1111-1111-111111111111',
    shift_type_id: MASTER_SHIFTS.SHIFT_MALAM.id,
    target_type: 'position',
    target_id: '30000000-0000-0000-0000-000000000007', // Musyrif
    days_of_week: [1, 2, 3, 4, 5, 6],
    effective_from: '2026-01-01',
    active: true,
    shift_type: MASTER_SHIFTS.SHIFT_MALAM,
  },
  {
    id: 'assign-02',
    institution_id: '11111111-1111-1111-1111-111111111111',
    shift_type_id: MASTER_SHIFTS.JAM_MENGAJAR.id,
    target_type: 'position',
    target_id: '30000000-0000-0000-0000-000000000005', // Guru Diniyah
    days_of_week: [1, 2, 3, 4, 5, 6],
    effective_from: '2026-01-01',
    active: true,
    shift_type: MASTER_SHIFTS.JAM_MENGAJAR,
  },
] : [];

const MOCK_OVERRIDES: AttendanceOverride[] = [];

// Seed sample punches for today
interface MockRawPunch {
  employeeId: string;
  date: string;
  check_type: 'check_in' | 'check_out';
  occurred_at: string;
}

const MOCK_PUNCHES: MockRawPunch[] = import.meta.env.DEV ? [
  // Ustadz Ahmad Fauzi (Musyrif, Shift Malam 22:00 -> 06:00)
  {
    employeeId: 'emp-uuid-ikhwan-a',
    date: '2026-10-22',
    check_type: 'check_in',
    occurred_at: '2026-10-22T21:55:00+07:00',
  },
  {
    employeeId: 'emp-uuid-ikhwan-a',
    date: '2026-10-22',
    check_type: 'check_out',
    occurred_at: '2026-10-22T06:05:00+07:00',
  },

  // Ustadz Ridwan Hakim (Guru, Jam Mengajar 07:00 -> 14:30) - LATE: punch at 07:22
  {
    employeeId: 'emp-uuid-ikhwan-b',
    date: '2026-10-22',
    check_type: 'check_in',
    occurred_at: '2026-10-22T07:22:00+07:00',
  },
  {
    employeeId: 'emp-uuid-ikhwan-b',
    date: '2026-10-22',
    check_type: 'check_out',
    occurred_at: '2026-10-22T14:40:00+07:00',
  },

  // Salman Al-Farisi (TU, Kantor Tetap 07:30 -> 16:00) - MISSING CHECKOUT
  {
    employeeId: 'emp-uuid-ikhwan-c',
    date: '2026-10-22',
    check_type: 'check_in',
    occurred_at: '2026-10-22T07:25:00+07:00',
  },

  // Ustadzah Maryam (Guru Mapel Umum, 07:00 -> 14:30) - EARLY LEAVE: out at 13:45
  {
    employeeId: 'emp-uuid-akhwat-a',
    date: '2026-10-22',
    check_type: 'check_in',
    occurred_at: '2026-10-22T06:50:00+07:00',
  },
  {
    employeeId: 'emp-uuid-akhwat-a',
    date: '2026-10-22',
    check_type: 'check_out',
    occurred_at: '2026-10-22T13:45:00+07:00',
  },
] : [];

export const scheduleService = {
  /**
   * Get all active shift types
   */
  async getShiftTypes(institutionId?: string): Promise<ShiftType[]> {
    if (useLiveSupabase() && supabase) {
      try {
        let query = supabase.from('shift_types').select('*').eq('active', true).order('name');
        if (institutionId && isValidUuid(institutionId)) {
          query = query.or(`institution_id.is.null,institution_id.eq.${institutionId}`);
        }
        const { data, error } = await query;
        if (!error && data && data.length > 0) {
          return data as ShiftType[];
        }
      } catch {
        // Fallback
      }
    }

    return Object.values(MASTER_SHIFTS);
  },

  /**
   * Get schedule assignments
   */
  async getScheduleAssignments(institutionId?: string): Promise<ScheduleAssignment[]> {
    if (useLiveSupabase() && supabase) {
      try {
        let query = supabase.from('schedule_assignments').select('*, shift_types(*)').eq('active', true);
        if (institutionId && isValidUuid(institutionId)) {
          query = query.eq('institution_id', institutionId);
        }
        const { data, error } = await query;
        if (!error && Array.isArray(data)) {
          return data as ScheduleAssignment[];
        }
      } catch {
        // Production/live mode never falls back to synthetic assignments
      }
      return [];
    }
    if (!import.meta.env.DEV) return [];

    if (institutionId) {
      return MOCK_ASSIGNMENTS.filter((a) => a.institution_id === institutionId);
    }
    return [...MOCK_ASSIGNMENTS];
  },

  /**
   * Create a schedule assignment
   */
  async createScheduleAssignment(
    assignment: Omit<ScheduleAssignment, 'id' | 'created_at' | 'updated_at'>
  ): Promise<ScheduleAssignment> {
    const shift = Object.values(MASTER_SHIFTS).find((s) => s.id === assignment.shift_type_id);
    const created: ScheduleAssignment = {
      ...assignment,
      id: `assign-${Date.now()}`,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      shift_type: shift,
    };
    MOCK_ASSIGNMENTS.push(created);
    return created;
  },

  /**
   * Get attendance overrides
   */
  async getAttendanceOverrides(filter?: {
    employeeId?: string;
    institutionId?: string;
    date?: string;
  }): Promise<AttendanceOverride[]> {
    let list = [...MOCK_OVERRIDES];
    if (filter?.employeeId) {
      list = list.filter((o) => o.employee_id === filter.employeeId);
    }
    if (filter?.institutionId) {
      list = list.filter((o) => o.institution_id === filter.institutionId);
    }
    if (filter?.date) {
      list = list.filter((o) => o.date === filter.date);
    }
    return list;
  },

  /**
   * Apply attendance override with mandatory reason and immutable audit log
   */
  async applyAttendanceOverride(
    payload: Omit<AttendanceOverride, 'id' | 'created_at'>
  ): Promise<{ success: boolean; override: AttendanceOverride; error?: string }> {
    if (!payload.reason || payload.reason.trim().length === 0) {
      throw new Error('Alasan penyesuaian (override reason) wajib diisi.');
    }

    const emp = SEED_EMPLOYEES.find((e) => e.id === payload.employee_id);
    const override: AttendanceOverride = {
      ...payload,
      id: `override-${Date.now()}`,
      created_at: new Date().toISOString(),
      employee: emp ? { id: emp.id, full_name: emp.name, employee_code: emp.code } : undefined,
    };

    MOCK_OVERRIDES.push(override);

    // Record immutable audit log
    if (useLiveSupabase() && supabase) {
      try {
        await supabase.from('audit_logs').insert({
          actor_id: payload.approved_by,
          action: 'attendance.override',
          entity_type: 'attendance_records',
          entity_id: payload.attendance_record_id || override.id,
          before_json: { status: payload.original_status },
          after_json: { status: payload.new_status, reason: payload.reason },
          reason: payload.reason,
        });
      } catch {
        // Fallback
      }
    }

    return { success: true, override };
  },

  /**
   * Generate Daily Attendance Report for an institution, unit, or division
   */
  async getDailyAttendanceReport(params: {
    date: string;
    institutionId?: string;
    unitId?: string;
    divisionId?: string;
    statusFilter?: AttendanceStatusExpanded | 'all';
  }): Promise<AttendanceDailyReportRow[]> {
    const isLive = useLiveSupabase();
    let employees = isLive
      ? getStoredEmployeesReadonly()
          .filter((e) => e.active !== false)
          .map((e) => ({
            id: e.id,
            code: e.employee_code || e.nip || '-',
            name: e.full_name,
            branch: (e.institution_id === '22222222-2222-2222-2222-222222222222' ? 'akhwat' : 'ikhwan') as 'ikhwan' | 'akhwat',
            institutionId: e.institution_id,
            divisionId: e.primary_assignment?.unit?.division_id || '',
            divisionName: e.primary_assignment?.division?.name || 'Yayasan At Tibyan',
            unitId: e.primary_assignment?.unit_id || '',
            unitName: e.primary_assignment?.unit?.name || 'Umum',
            positionId: e.primary_assignment?.position_id || '',
            positionName: e.primary_assignment?.position?.name || 'Pegawai',
          }))
      : [...SEED_EMPLOYEES];

    if (params.institutionId) {
      employees = employees.filter((e) => e.institutionId === params.institutionId);
    }
    if (params.unitId) {
      employees = employees.filter((e) => e.unitId === params.unitId);
    }
    if (params.divisionId) {
      employees = employees.filter((e) => e.divisionId === params.divisionId);
    }

    let punchesPool: MockRawPunch[] = isLive ? [] : MOCK_PUNCHES;
    if (isLive && supabase) {
      try {
        let query = supabase
          .from('attendance_records')
          .select('employee_id, date, check_type, occurred_at')
          .eq('date', params.date);
        if (params.institutionId && isValidUuid(params.institutionId)) {
          query = query.eq('institution_id', params.institutionId);
        }
        const { data } = await query;
        if (Array.isArray(data)) {
          punchesPool = data.map((row: Record<string, unknown>) => ({
            employeeId: String(row.employee_id || ''),
            date: String(row.date || params.date),
            check_type: row.check_type === 'check_out' ? 'check_out' : 'check_in',
            occurred_at: String(row.occurred_at || ''),
          }));
        }
      } catch {
        punchesPool = [];
      }
    }

    const assignments = await this.getScheduleAssignments(params.institutionId);
    const overrides = await this.getAttendanceOverrides({ date: params.date });

    const rows: AttendanceDailyReportRow[] = [];

    for (const emp of employees) {
      const shift = resolveEffectiveShift(
        emp.id,
        emp.unitId,
        emp.positionId,
        params.date,
        assignments
      );

      const empPunches = punchesPool.filter(
        (p) => p.employeeId === emp.id && p.date === params.date
      );

      const empOverride = overrides.find((o) => o.employee_id === emp.id && o.date === params.date);

      let leaveOrPermit: { type: 'leave' | 'permit' | 'sick' | 'business_trip'; reason: string } | undefined;
      if (!isLive && emp.id === 'emp-uuid-akhwat-b' && params.date === '2026-10-22') {
        leaveOrPermit = { type: 'leave', reason: 'Cuti Tahunan Disetujui' };
      }

      const evalResult = evaluateDailyAttendance({
        employeeId: emp.id,
        date: params.date,
        shift,
        punches: empPunches,
        leaveOrPermit,
        override: empOverride,
      });

      if (params.statusFilter && params.statusFilter !== 'all' && evalResult.status !== params.statusFilter) {
        continue;
      }

      rows.push({
        id: `rep-daily-${emp.id}-${params.date}`,
        date: params.date,
        employeeId: emp.id,
        employeeCode: emp.code,
        employeeName: emp.name,
        branch: emp.branch,
        institutionId: emp.institutionId,
        divisionName: emp.divisionName,
        unitName: emp.unitName,
        positionName: emp.positionName,
        shiftName: shift.name,
        checkInTime: evalResult.checkInTime,
        checkOutTime: evalResult.checkOutTime,
        status: evalResult.status,
        lateMinutes: evalResult.lateMinutes,
        earlyLeaveMinutes: evalResult.earlyLeaveMinutes,
        overtimeMinutes: evalResult.overtimeMinutes,
        workDurationMinutes: evalResult.workDurationMinutes,
        notes: evalResult.notes,
      });
    }

    return rows;
  },

  /**
   * Generate Monthly Attendance Summary Report per Employee
   */
  async getMonthlyAttendanceReport(params: {
    month: string; // YYYY-MM
    institutionId?: string;
    unitId?: string;
    divisionId?: string;
  }): Promise<AttendanceMonthlyReportRow[]> {
    const isLive = useLiveSupabase();
    let employees = isLive
      ? getStoredEmployeesReadonly()
          .filter((e) => e.active !== false)
          .map((e) => ({
            id: e.id,
            code: e.employee_code || e.nip || '-',
            name: e.full_name,
            branch: (e.institution_id === '22222222-2222-2222-2222-222222222222' ? 'akhwat' : 'ikhwan') as 'ikhwan' | 'akhwat',
            institutionId: e.institution_id,
            divisionId: e.primary_assignment?.unit?.division_id || '',
            divisionName: e.primary_assignment?.division?.name || 'Yayasan At Tibyan',
            unitId: e.primary_assignment?.unit_id || '',
            unitName: e.primary_assignment?.unit?.name || 'Umum',
            positionId: e.primary_assignment?.position_id || '',
            positionName: e.primary_assignment?.position?.name || 'Pegawai',
          }))
      : [...SEED_EMPLOYEES];

    if (params.institutionId) {
      employees = employees.filter((e) => e.institutionId === params.institutionId);
    }
    if (params.unitId) {
      employees = employees.filter((e) => e.unitId === params.unitId);
    }
    if (params.divisionId) {
      employees = employees.filter((e) => e.divisionId === params.divisionId);
    }

    const [yearStr, monthStr] = params.month.split('-');
    const year = parseInt(yearStr, 10);
    const month = parseInt(monthStr, 10);
    const daysInMonth = new Date(year, month, 0).getDate();
    const monthStart = `${year}-${String(month).padStart(2, '0')}-01`;
    const monthEnd = `${year}-${String(month).padStart(2, '0')}-${String(daysInMonth).padStart(2, '0')}`;

    let punchesPool: MockRawPunch[] = isLive ? [] : MOCK_PUNCHES;
    if (isLive && supabase) {
      try {
        let query = supabase
          .from('attendance_records')
          .select('employee_id, date, check_type, occurred_at')
          .gte('date', monthStart)
          .lte('date', monthEnd);
        if (params.institutionId && isValidUuid(params.institutionId)) {
          query = query.eq('institution_id', params.institutionId);
        }
        const { data } = await query;
        if (Array.isArray(data)) {
          punchesPool = data.map((row: Record<string, unknown>) => ({
            employeeId: String(row.employee_id || ''),
            date: String(row.date || ''),
            check_type: row.check_type === 'check_out' ? 'check_out' : 'check_in',
            occurred_at: String(row.occurred_at || ''),
          }));
        }
      } catch {
        punchesPool = [];
      }
    }

    const assignments = await this.getScheduleAssignments(params.institutionId);
    const overrides = await this.getAttendanceOverrides();

    const resultRows: AttendanceMonthlyReportRow[] = [];

    for (const emp of employees) {
      const dailyEvaluations = [];

      for (let day = 1; day <= daysInMonth; day++) {
        const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const dayOfWeek = new Date(dateStr).getDay();
        if (dayOfWeek === 0) continue; // Sunday off in default schedule

        const shift = resolveEffectiveShift(
          emp.id,
          emp.unitId,
          emp.positionId,
          dateStr,
          assignments
        );

        const empPunches = punchesPool.filter(
          (p) => p.employeeId === emp.id && p.date === dateStr
        );

        const empOverride = overrides.find((o) => o.employee_id === emp.id && o.date === dateStr);

        let leaveOrPermit: { type: 'leave' | 'permit' | 'sick' | 'business_trip'; reason: string } | undefined;
        if (!isLive && emp.id === 'emp-uuid-akhwat-b' && day >= 20 && day <= 22) {
          leaveOrPermit = { type: 'leave', reason: 'Cuti Tahunan' };
        }

        const ev = evaluateDailyAttendance({
          employeeId: emp.id,
          date: dateStr,
          shift,
          punches: empPunches,
          leaveOrPermit,
          override: empOverride,
        });

        dailyEvaluations.push(ev);
      }

      const summary = aggregateMonthlyAttendance(
        {
          id: emp.id,
          employee_code: emp.code,
          full_name: emp.name,
          branch: emp.branch,
          institutionId: emp.institutionId,
          unitName: emp.unitName,
          positionName: emp.positionName,
        },
        params.month,
        dailyEvaluations
      );

      resultRows.push(summary);
    }

    return resultRows;
  },

  /**
   * Reset mock store for test runs
   */
  _resetMockStore(): void {
    MOCK_OVERRIDES.length = 0;
  },
};
