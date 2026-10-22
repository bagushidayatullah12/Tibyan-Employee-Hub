// src/utils/attendanceNormalizer.ts
// Attendance normalization utility for Yayasan Ponpes At Tibyan
// Translates raw fingerprint punch timestamps into structured check-in / check-out records

import { AttendanceCheckType, AttendanceStatus } from '@/types/fingerprint';

export interface SchedulePolicy {
  standardCheckInTime: string; // "07:00"
  standardCheckOutTime: string; // "16:00"
  morningWindowStart: string; // "05:00"
  morningWindowEnd: string; // "11:59"
  afternoonWindowStart: string; // "12:00"
  afternoonWindowEnd: string; // "22:00"
  duplicateWindowMinutes: number; // 2 minutes
}

export const DEFAULT_SCHEDULE_POLICY: SchedulePolicy = {
  standardCheckInTime: '07:00',
  standardCheckOutTime: '16:00',
  morningWindowStart: '05:00',
  morningWindowEnd: '11:59',
  afternoonWindowStart: '12:00',
  afternoonWindowEnd: '22:00',
  duplicateWindowMinutes: 2,
};

export interface NormalizedPunchResult {
  date: string; // YYYY-MM-DD
  checkType: AttendanceCheckType;
  status: AttendanceStatus;
  minutesLate: number;
  timeString: string; // HH:mm:ss
}

/**
 * Parses time string "HH:mm" into minutes since start of day
 */
export function timeToMinutes(timeStr: string): number {
  const parts = timeStr.split(':');
  const hours = parseInt(parts[0], 10);
  const minutes = parseInt(parts[1], 10);
  return hours * 60 + minutes;
}

/**
 * Normalizes a single punch timestamp into an attendance classification
 */
export function classifyPunch(
  occurredAtIso: string,
  policy: SchedulePolicy = DEFAULT_SCHEDULE_POLICY
): NormalizedPunchResult {
  const dateObj = new Date(occurredAtIso);
  
  // Format local date YYYY-MM-DD
  const year = dateObj.getFullYear();
  const month = String(dateObj.getMonth() + 1).padStart(2, '0');
  const day = String(dateObj.getDate()).padStart(2, '0');
  const date = `${year}-${month}-${day}`;

  const hours = dateObj.getHours();
  const minutes = dateObj.getMinutes();
  const seconds = dateObj.getSeconds();
  const punchMinutes = hours * 60 + minutes;
  const timeString = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;

  const morningStart = timeToMinutes(policy.morningWindowStart);
  const morningEnd = timeToMinutes(policy.morningWindowEnd);
  const afternoonStart = timeToMinutes(policy.afternoonWindowStart);
  const afternoonEnd = timeToMinutes(policy.afternoonWindowEnd);

  const targetCheckIn = timeToMinutes(policy.standardCheckInTime);
  const targetCheckOut = timeToMinutes(policy.standardCheckOutTime);

  // Determine if morning (check_in) or afternoon (check_out)
  if (punchMinutes >= morningStart && punchMinutes <= morningEnd) {
    const isLate = punchMinutes > targetCheckIn;
    const minutesLate = isLate ? punchMinutes - targetCheckIn : 0;
    return {
      date,
      checkType: 'check_in',
      status: isLate ? 'late' : 'on_time',
      minutesLate,
      timeString,
    };
  } else if (punchMinutes >= afternoonStart && punchMinutes <= afternoonEnd) {
    const isEarlyLeave = punchMinutes < targetCheckOut;
    return {
      date,
      checkType: 'check_out',
      status: isEarlyLeave ? 'early_leave' : 'on_time',
      minutesLate: 0,
      timeString,
    };
  } else if (punchMinutes > afternoonEnd) {
    return {
      date,
      checkType: 'overtime_out',
      status: 'overtime',
      minutesLate: 0,
      timeString,
    };
  } else {
    // Before morning start (e.g. early tahajjud / subuh duty)
    return {
      date,
      checkType: 'check_in',
      status: 'on_time',
      minutesLate: 0,
      timeString,
    };
  }
}

/**
 * Checks if two punch timestamps are within the duplicate threshold window
 */
export function isDuplicatePunch(
  timestampA: string,
  timestampB: string,
  thresholdMinutes: number = 2
): boolean {
  const diffMs = Math.abs(new Date(timestampA).getTime() - new Date(timestampB).getTime());
  return diffMs <= thresholdMinutes * 60 * 1000;
}
