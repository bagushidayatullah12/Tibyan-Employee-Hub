// src/utils/workScheduleEngine.ts
// Core calculation and evaluation engine for work schedules, shifts, attendance rules, and reports

import {
  ShiftType,
  ScheduleAssignment,
  AttendanceOverride,
  DailyAttendanceEvaluation,
  AttendanceMonthlyReportRow,
} from '@/types/schedule';

export const MASTER_SHIFTS: Record<string, ShiftType> = {
  KANTOR_TETAP: {
    id: 'c0000000-0000-0000-0000-000000000001',
    code: 'KANTOR_TETAP',
    name: 'Jadwal Kantor Tetap / Tata Usaha',
    schedule_category: 'kantor_tetap',
    start_time: '07:30:00',
    end_time: '16:00:00',
    is_overnight: false,
    tolerance_late_minutes: 15,
    min_work_hours: 8.0,
    check_in_window_start: '06:30:00',
    check_in_window_end: '09:00:00',
    check_out_window_start: '15:30:00',
    check_out_window_end: '18:30:00',
    break_duration_minutes: 60,
    active: true,
  },
  JAM_MENGAJAR: {
    id: 'c0000000-0000-0000-0000-000000000002',
    code: 'JAM_MENGAJAR',
    name: 'Jam Mengajar Diniyah & Akademik',
    schedule_category: 'jam_mengajar',
    start_time: '07:00:00',
    end_time: '14:30:00',
    is_overnight: false,
    tolerance_late_minutes: 10,
    min_work_hours: 7.5,
    check_in_window_start: '06:15:00',
    check_in_window_end: '08:00:00',
    check_out_window_start: '14:00:00',
    check_out_window_end: '16:30:00',
    break_duration_minutes: 45,
    active: true,
  },
  SHIFT_PAGI: {
    id: 'c0000000-0000-0000-0000-000000000003',
    code: 'SHIFT_PAGI',
    name: 'Shift Pagi (Kebersihan / Dapur / Sarpras)',
    schedule_category: 'shift_pagi',
    start_time: '06:00:00',
    end_time: '14:00:00',
    is_overnight: false,
    tolerance_late_minutes: 10,
    min_work_hours: 8.0,
    check_in_window_start: '05:00:00',
    check_in_window_end: '07:00:00',
    check_out_window_start: '13:45:00',
    check_out_window_end: '15:30:00',
    break_duration_minutes: 60,
    active: true,
  },
  SHIFT_SORE: {
    id: 'c0000000-0000-0000-0000-000000000004',
    code: 'SHIFT_SORE',
    name: 'Shift Sore (Operasional & Keamanan)',
    schedule_category: 'shift_sore',
    start_time: '14:00:00',
    end_time: '22:00:00',
    is_overnight: false,
    tolerance_late_minutes: 15,
    min_work_hours: 8.0,
    check_in_window_start: '13:00:00',
    check_in_window_end: '15:00:00',
    check_out_window_start: '21:45:00',
    check_out_window_end: '23:30:00',
    break_duration_minutes: 60,
    active: true,
  },
  SHIFT_MALAM: {
    id: 'c0000000-0000-0000-0000-000000000005',
    code: 'SHIFT_MALAM',
    name: 'Shift Malam (Musyrif Asrama / Ronda Keamanan)',
    schedule_category: 'shift_malam',
    start_time: '22:00:00',
    end_time: '06:00:00',
    is_overnight: true, // Overnight / Midnight shift!
    tolerance_late_minutes: 15,
    min_work_hours: 8.0,
    check_in_window_start: '21:00:00',
    check_in_window_end: '23:30:00',
    check_out_window_start: '05:30:00',
    check_out_window_end: '07:30:00',
    break_duration_minutes: 60,
    active: true,
  },
  PIKET_ASRAMA: {
    id: 'c0000000-0000-0000-0000-000000000006',
    code: 'PIKET_ASRAMA',
    name: 'Piket Pembinaan Santri Akhir Pekan',
    schedule_category: 'piket',
    start_time: '08:00:00',
    end_time: '20:00:00',
    is_overnight: false,
    tolerance_late_minutes: 15,
    min_work_hours: 12.0,
    check_in_window_start: '07:00:00',
    check_in_window_end: '09:00:00',
    check_out_window_start: '19:45:00',
    check_out_window_end: '21:30:00',
    break_duration_minutes: 120,
    active: true,
  },
  FLEKSIBEL: {
    id: 'c0000000-0000-0000-0000-000000000007',
    code: 'FLEKSIBEL',
    name: 'Jadwal Fleksibel (Manajemen & Pimpinan)',
    schedule_category: 'fleksibel',
    start_time: null,
    end_time: null,
    is_overnight: false,
    tolerance_late_minutes: 0,
    min_work_hours: 8.0,
    check_in_window_start: '06:00:00',
    check_in_window_end: '18:00:00',
    check_out_window_start: '14:00:00',
    check_out_window_end: '23:59:00',
    break_duration_minutes: 60,
    active: true,
  },
};

/**
 * Converts "HH:mm:ss" or "HH:mm" into minutes since midnight
 */
export function parseTimeToMinutes(timeStr: string | null): number {
  if (!timeStr) return 0;
  const parts = timeStr.split(':').map((p) => parseInt(p, 10));
  return parts[0] * 60 + (parts[1] || 0);
}

/**
 * Extracts local time (HH:mm) from an ISO string in Asia/Jakarta timezone
 */
export function getJakartaTimeString(isoString: string): string {
  const d = new Date(isoString);
  // Asia/Jakarta is UTC+7
  const utc = d.getTime() + d.getTimezoneOffset() * 60000;
  const jakartaTime = new Date(utc + 7 * 3600000);
  const hours = String(jakartaTime.getHours()).padStart(2, '0');
  const minutes = String(jakartaTime.getMinutes()).padStart(2, '0');
  const seconds = String(jakartaTime.getSeconds()).padStart(2, '0');
  return `${hours}:${minutes}:${seconds}`;
}

/**
 * Extracts minutes from midnight for an ISO timestamp in Asia/Jakarta
 */
export function getJakartaMinutes(isoString: string): number {
  const timeStr = getJakartaTimeString(isoString);
  return parseTimeToMinutes(timeStr);
}

/**
 * Resolves the effective shift for an employee on a given date
 * Hierarchy: Individual Employee > Position > Unit > Default (KANTOR_TETAP)
 */
export function resolveEffectiveShift(
  employeeId: string,
  unitId?: string,
  positionId?: string,
  dateStr?: string,
  assignments: ScheduleAssignment[] = []
): ShiftType {
  const date = dateStr ? new Date(dateStr) : new Date();
  const dayOfWeek = date.getDay(); // 0=Sunday, 1=Monday...

  // 1. Direct Employee Assignment
  const empAssign = assignments.find(
    (a) =>
      a.active &&
      a.target_type === 'employee' &&
      a.target_id === employeeId &&
      a.days_of_week.includes(dayOfWeek)
  );
  if (empAssign?.shift_type) return empAssign.shift_type;

  // 2. Position Assignment
  if (positionId) {
    const posAssign = assignments.find(
      (a) =>
        a.active &&
        a.target_type === 'position' &&
        a.target_id === positionId &&
        a.days_of_week.includes(dayOfWeek)
    );
    if (posAssign?.shift_type) return posAssign.shift_type;
  }

  // 3. Unit Assignment
  if (unitId) {
    const unitAssign = assignments.find(
      (a) =>
        a.active &&
        a.target_type === 'unit' &&
        a.target_id === unitId &&
        a.days_of_week.includes(dayOfWeek)
    );
    if (unitAssign?.shift_type) return unitAssign.shift_type;
  }

  // 4. Default Fallback
  return MASTER_SHIFTS.KANTOR_TETAP;
}

export interface EvaluateAttendanceParams {
  employeeId: string;
  date: string; // YYYY-MM-DD
  shift: ShiftType;
  punches: Array<{
    check_type: 'check_in' | 'check_out' | 'break_out' | 'break_in' | 'overtime_in' | 'overtime_out';
    occurred_at: string; // ISO 8601
  }>;
  leaveOrPermit?: {
    type: 'leave' | 'permit' | 'sick' | 'business_trip';
    reason: string;
  };
  override?: AttendanceOverride;
}

/**
 * Evaluates daily attendance for an employee against their assigned shift and policies
 */
export function evaluateDailyAttendance(params: EvaluateAttendanceParams): DailyAttendanceEvaluation {
  const { employeeId, date, shift, punches, leaveOrPermit, override } = params;

  // 1. Check Manual Override first
  if (override) {
    return {
      employeeId,
      date,
      shift,
      checkInTime: override.adjusted_check_in || override.original_check_in || null,
      checkOutTime: override.adjusted_check_out || override.original_check_out || null,
      status: override.new_status,
      lateMinutes: 0,
      earlyLeaveMinutes: 0,
      workDurationMinutes: Math.round(shift.min_work_hours * 60),
      overtimeMinutes: 0,
      isMissingCheckOut: false,
      isMissingCheckIn: false,
      isOverridden: true,
      overrideReason: override.reason,
      notes: `Penyesuaian manual: ${override.reason}`,
    };
  }

  // 2. Check Approved Leave / Permit / Sick / Business Trip
  if (leaveOrPermit) {
    return {
      employeeId,
      date,
      shift,
      checkInTime: null,
      checkOutTime: null,
      status: leaveOrPermit.type,
      lateMinutes: 0,
      earlyLeaveMinutes: 0,
      workDurationMinutes: 0,
      overtimeMinutes: 0,
      isMissingCheckOut: false,
      isMissingCheckIn: false,
      isOverridden: false,
      notes: leaveOrPermit.reason,
    };
  }

  // 3. Normal Punches Evaluation
  const checkInPunches = punches
    .filter((p) => p.check_type === 'check_in')
    .sort((a, b) => a.occurred_at.localeCompare(b.occurred_at));

  const checkOutPunches = punches
    .filter((p) => p.check_type === 'check_out')
    .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at)); // Latest checkout

  const checkIn = checkInPunches.length > 0 ? checkInPunches[0].occurred_at : null;
  const checkOut = checkOutPunches.length > 0 ? checkOutPunches[0].occurred_at : null;

  // No punches at all -> Absent (Alpa)
  if (!checkIn && !checkOut) {
    return {
      employeeId,
      date,
      shift,
      checkInTime: null,
      checkOutTime: null,
      status: 'absent',
      lateMinutes: 0,
      earlyLeaveMinutes: 0,
      workDurationMinutes: 0,
      overtimeMinutes: 0,
      isMissingCheckOut: false,
      isMissingCheckIn: false,
      isOverridden: false,
      notes: 'Tidak ada rekaman kehadiran (Alpa)',
    };
  }

  // Missing Check-in
  if (!checkIn && checkOut) {
    return {
      employeeId,
      date,
      shift,
      checkInTime: null,
      checkOutTime: checkOut,
      status: 'missing_checkin',
      lateMinutes: 0,
      earlyLeaveMinutes: 0,
      workDurationMinutes: 0,
      overtimeMinutes: 0,
      isMissingCheckOut: false,
      isMissingCheckIn: true,
      isOverridden: false,
      notes: 'Tidak ada rekaman tap masuk',
    };
  }

  // Missing Check-out
  if (checkIn && !checkOut) {
    let lateMinutes = 0;
    if (shift.start_time) {
      const punchMinutes = getJakartaMinutes(checkIn);
      const shiftStartMinutes = parseTimeToMinutes(shift.start_time);
      const thresholdMinutes = shiftStartMinutes + shift.tolerance_late_minutes;
      if (punchMinutes > thresholdMinutes) {
        lateMinutes = punchMinutes - shiftStartMinutes;
      }
    }

    return {
      employeeId,
      date,
      shift,
      checkInTime: checkIn,
      checkOutTime: null,
      status: 'missing_checkout',
      lateMinutes,
      earlyLeaveMinutes: 0,
      workDurationMinutes: 0,
      overtimeMinutes: 0,
      isMissingCheckOut: true,
      isMissingCheckIn: false,
      isOverridden: false,
      notes: 'Lupa check-out / tidak ada tap pulang',
    };
  }

  // Both Check-In and Check-Out exist
  const inMinutes = getJakartaMinutes(checkIn!);
  const outMinutes = getJakartaMinutes(checkOut!);

  // Duration in minutes
  const rawDuration = shift.is_overnight
    ? (1440 - inMinutes) + outMinutes
    : Math.max(0, outMinutes - inMinutes);

  const workDurationMinutes = Math.max(0, rawDuration - shift.break_duration_minutes);

  // Flexible Schedule Logic
  if (shift.schedule_category === 'fleksibel') {
    const requiredMinutes = shift.min_work_hours * 60;
    if (workDurationMinutes < requiredMinutes) {
      const earlyLeaveMinutes = Math.round(requiredMinutes - workDurationMinutes);
      return {
        employeeId,
        date,
        shift,
        checkInTime: checkIn,
        checkOutTime: checkOut,
        status: 'early_leave',
        lateMinutes: 0,
        earlyLeaveMinutes,
        workDurationMinutes,
        overtimeMinutes: 0,
        isMissingCheckOut: false,
        isMissingCheckIn: false,
        isOverridden: false,
        notes: `Jam kerja kurang ${earlyLeaveMinutes} menit dari target 8 jam`,
      };
    }
    return {
      employeeId,
      date,
      shift,
      checkInTime: checkIn,
      checkOutTime: checkOut,
      status: 'on_time',
      lateMinutes: 0,
      earlyLeaveMinutes: 0,
      workDurationMinutes,
      overtimeMinutes: Math.max(0, workDurationMinutes - requiredMinutes),
      isMissingCheckOut: false,
      isMissingCheckIn: false,
      isOverridden: false,
    };
  }

  // Fixed Time Schedules (Kantor Tetap, Jam Mengajar, Shift Pagi, Shift Sore, Shift Malam, Piket)
  let lateMinutes = 0;
  let earlyLeaveMinutes = 0;
  let overtimeMinutes = 0;

  if (shift.start_time) {
    const shiftStartMinutes = parseTimeToMinutes(shift.start_time);
    const lateThreshold = shiftStartMinutes + shift.tolerance_late_minutes;
    if (inMinutes > lateThreshold) {
      lateMinutes = inMinutes - shiftStartMinutes;
    }
  }

  if (shift.end_time) {
    const shiftEndMinutes = parseTimeToMinutes(shift.end_time);
    if (outMinutes < shiftEndMinutes) {
      earlyLeaveMinutes = shiftEndMinutes - outMinutes;
    } else if (outMinutes > shiftEndMinutes + 60) {
      // Overtime if punch out is more than 60 mins past schedule
      overtimeMinutes = outMinutes - shiftEndMinutes;
    }
  }

  let finalStatus: DailyAttendanceEvaluation['status'] = 'on_time';
  if (lateMinutes > 0) {
    finalStatus = 'late';
  } else if (earlyLeaveMinutes > 0) {
    finalStatus = 'early_leave';
  } else if (overtimeMinutes >= 60) {
    finalStatus = 'overtime';
  }

  return {
    employeeId,
    date,
    shift,
    checkInTime: checkIn,
    checkOutTime: checkOut,
    status: finalStatus,
    lateMinutes,
    earlyLeaveMinutes,
    workDurationMinutes,
    overtimeMinutes,
    isMissingCheckOut: false,
    isMissingCheckIn: false,
    isOverridden: false,
  };
}

/**
 * Aggregates daily evaluations into a monthly attendance summary row
 */
export function aggregateMonthlyAttendance(
  employee: {
    id: string;
    employee_code: string;
    full_name: string;
    branch: 'ikhwan' | 'akhwat';
    institutionId: string;
    unitName: string;
    positionName: string;
  },
  periodMonth: string,
  evaluations: DailyAttendanceEvaluation[]
): AttendanceMonthlyReportRow {
  let presentDays = 0;
  let onTimeCount = 0;
  let lateCount = 0;
  let totalLateMinutes = 0;
  let earlyLeaveCount = 0;
  let totalEarlyLeaveMinutes = 0;
  let missingCheckoutCount = 0;
  let leaveDays = 0;
  let permitDays = 0;
  let sickDays = 0;
  let businessTripDays = 0;
  let absentDays = 0;
  let totalOvertimeMinutes = 0;

  for (const ev of evaluations) {
    if (ev.status === 'on_time') {
      presentDays++;
      onTimeCount++;
    } else if (ev.status === 'late') {
      presentDays++;
      lateCount++;
      totalLateMinutes += ev.lateMinutes;
    } else if (ev.status === 'early_leave') {
      presentDays++;
      earlyLeaveCount++;
      totalEarlyLeaveMinutes += ev.earlyLeaveMinutes;
    } else if (ev.status === 'overtime') {
      presentDays++;
      onTimeCount++;
      totalOvertimeMinutes += ev.overtimeMinutes;
    } else if (ev.status === 'missing_checkout') {
      presentDays++;
      missingCheckoutCount++;
      if (ev.lateMinutes > 0) {
        lateCount++;
        totalLateMinutes += ev.lateMinutes;
      }
    } else if (ev.status === 'leave') {
      leaveDays++;
    } else if (ev.status === 'permit') {
      permitDays++;
    } else if (ev.status === 'sick') {
      sickDays++;
    } else if (ev.status === 'business_trip') {
      businessTripDays++;
    } else if (ev.status === 'absent') {
      absentDays++;
    }

    totalOvertimeMinutes += ev.overtimeMinutes;
  }

  return {
    employeeId: employee.id,
    employeeCode: employee.employee_code,
    employeeName: employee.full_name,
    branch: employee.branch,
    institutionId: employee.institutionId,
    unitName: employee.unitName,
    positionName: employee.positionName,
    periodMonth,
    totalWorkDays: evaluations.length,
    presentDays,
    onTimeCount,
    lateCount,
    totalLateMinutes,
    earlyLeaveCount,
    totalEarlyLeaveMinutes,
    missingCheckoutCount,
    leaveDays,
    permitDays,
    sickDays,
    businessTripDays,
    absentDays,
    overtimeHours: Math.round((totalOvertimeMinutes / 60) * 10) / 10,
  };
}
