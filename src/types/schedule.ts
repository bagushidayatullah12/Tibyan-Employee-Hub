// src/types/schedule.ts
// Work schedules, shifts, attendance evaluations, overrides, and reporting types

export type ScheduleCategory =
  | 'kantor_tetap'
  | 'jam_mengajar'
  | 'shift_pagi'
  | 'shift_sore'
  | 'shift_malam'
  | 'piket'
  | 'fleksibel';

export interface ShiftType {
  id: string;
  institution_id?: string | null;
  code: string;
  name: string;
  description?: string | null;
  schedule_category: ScheduleCategory;
  start_time: string | null; // e.g. "07:30:00"
  end_time: string | null; // e.g. "16:00:00"
  is_overnight: boolean; // e.g. true for 22:00 -> 06:00
  tolerance_late_minutes: number;
  min_work_hours: number;
  check_in_window_start: string | null;
  check_in_window_end: string | null;
  check_out_window_start: string | null;
  check_out_window_end: string | null;
  break_duration_minutes: number;
  active: boolean;
  created_at?: string;
  updated_at?: string;
}

export type ScheduleAssignmentTargetType = 'employee' | 'unit' | 'position';

export interface ScheduleAssignment {
  id: string;
  institution_id: string;
  shift_type_id: string;
  target_type: ScheduleAssignmentTargetType;
  target_id: string;
  days_of_week: number[]; // 1=Mon, ..., 6=Sat, 0=Sun
  effective_from: string; // YYYY-MM-DD
  effective_to?: string | null;
  notes?: string | null;
  active: boolean;
  created_at?: string;
  updated_at?: string;
  shift_type?: ShiftType;
}

export type AttendanceStatusExpanded =
  | 'on_time'
  | 'late'
  | 'early_leave'
  | 'missing_checkout'
  | 'missing_checkin'
  | 'overtime'
  | 'permit'
  | 'sick'
  | 'leave'
  | 'business_trip'
  | 'absent';

export type AttendanceOverrideType =
  | 'hadir_manual'
  | 'izin'
  | 'sakit'
  | 'cuti'
  | 'dinas_luar'
  | 'lupa_checkout'
  | 'lembur_approved'
  | 'koreksi_jam';

export interface AttendanceOverride {
  id: string;
  attendance_record_id?: string | null;
  employee_id: string;
  institution_id: string;
  date: string; // YYYY-MM-DD
  override_type: AttendanceOverrideType;
  original_status?: string | null;
  new_status: AttendanceStatusExpanded;
  original_check_in?: string | null;
  original_check_out?: string | null;
  adjusted_check_in?: string | null;
  adjusted_check_out?: string | null;
  reason: string; // Mandatory!
  approved_by: string;
  attachment_url?: string | null;
  created_at: string;
  employee?: {
    id: string;
    full_name: string;
    employee_code: string;
  };
  approver?: {
    id: string;
    full_name: string;
  };
}

export interface DailyAttendanceEvaluation {
  employeeId: string;
  date: string;
  shift: ShiftType;
  checkInTime: string | null;
  checkOutTime: string | null;
  status: AttendanceStatusExpanded;
  lateMinutes: number;
  earlyLeaveMinutes: number;
  workDurationMinutes: number;
  overtimeMinutes: number;
  isMissingCheckOut: boolean;
  isMissingCheckIn: boolean;
  isOverridden: boolean;
  overrideReason?: string;
  notes?: string;
}

export interface AttendanceDailyReportRow {
  id: string;
  date: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  branch: 'ikhwan' | 'akhwat';
  institutionId: string;
  divisionName: string;
  unitName: string;
  positionName: string;
  shiftName: string;
  checkInTime: string | null;
  checkOutTime: string | null;
  status: AttendanceStatusExpanded;
  lateMinutes: number;
  earlyLeaveMinutes: number;
  overtimeMinutes: number;
  workDurationMinutes: number;
  notes?: string | null;
}

export interface AttendanceMonthlyReportRow {
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  branch: 'ikhwan' | 'akhwat';
  institutionId: string;
  unitName: string;
  positionName: string;
  periodMonth: string; // e.g. "2026-10"
  totalWorkDays: number;
  presentDays: number;
  onTimeCount: number;
  lateCount: number;
  totalLateMinutes: number;
  earlyLeaveCount: number;
  totalEarlyLeaveMinutes: number;
  missingCheckoutCount: number;
  leaveDays: number;
  permitDays: number;
  sickDays: number;
  businessTripDays: number;
  absentDays: number;
  overtimeHours: number;
}
