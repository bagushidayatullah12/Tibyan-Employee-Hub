// src/test/workScheduleAndAttendanceRules.test.ts
// Unit & Integration tests for work schedules, shifts, midnight shifts, Asia/Jakarta timezone, overrides, and reports

import { describe, it, expect, beforeEach } from 'vitest';
import {
  MASTER_SHIFTS,
  getJakartaTimeString,
  getJakartaMinutes,
  parseTimeToMinutes,
  resolveEffectiveShift,
  evaluateDailyAttendance,
  aggregateMonthlyAttendance,
} from '../utils/workScheduleEngine';
import { scheduleService } from '../services/scheduleService';

describe('Work Schedules, Shift Rules & Attendance Normalization Engine', () => {
  beforeEach(() => {
    scheduleService._resetMockStore();
  });

  describe('Timezone Asia/Jakarta (WIB, UTC+7) Handling', () => {
    it('converts UTC ISO timestamps to correct Asia/Jakarta (WIB) time string', () => {
      // 00:30 UTC = 07:30 WIB
      const timeStr = getJakartaTimeString('2026-10-22T00:30:00Z');
      expect(timeStr).toBe('07:30:00');

      // 09:00 UTC = 16:00 WIB
      const timeStr2 = getJakartaTimeString('2026-10-22T09:00:00Z');
      expect(timeStr2).toBe('16:00:00');
    });

    it('calculates minutes from midnight correctly in Asia/Jakarta', () => {
      // 07:30:00 = 7 * 60 + 30 = 450 minutes
      const minutes = getJakartaMinutes('2026-10-22T00:30:00Z');
      expect(minutes).toBe(450);
    });

    it('parses time strings like HH:mm:ss accurately', () => {
      expect(parseTimeToMinutes('07:30:00')).toBe(450);
      expect(parseTimeToMinutes('16:00:00')).toBe(960);
      expect(parseTimeToMinutes('22:00:00')).toBe(1320);
      expect(parseTimeToMinutes('06:00:00')).toBe(360);
    });
  });

  describe('Schedule Assignment Resolution Hierarchy', () => {
    it('resolves direct employee assignment as highest priority', () => {
      const shift = resolveEffectiveShift(
        'emp-custom-1',
        'unit-tu',
        'pos-guru',
        '2026-10-22',
        [
          {
            id: 'a1',
            institution_id: 'inst-1',
            shift_type_id: MASTER_SHIFTS.FLEKSIBEL.id,
            target_type: 'employee',
            target_id: 'emp-custom-1',
            days_of_week: [1, 2, 3, 4, 5, 6],
            effective_from: '2026-01-01',
            active: true,
            shift_type: MASTER_SHIFTS.FLEKSIBEL,
          },
        ]
      );

      expect(shift.code).toBe('FLEKSIBEL');
    });

    it('resolves position assignment when no direct employee assignment exists', () => {
      const shift = resolveEffectiveShift(
        'emp-musyrif-1',
        'unit-asrama',
        'pos-musyrif',
        '2026-10-22',
        [
          {
            id: 'a2',
            institution_id: 'inst-1',
            shift_type_id: MASTER_SHIFTS.SHIFT_MALAM.id,
            target_type: 'position',
            target_id: 'pos-musyrif',
            days_of_week: [1, 2, 3, 4, 5, 6],
            effective_from: '2026-01-01',
            active: true,
            shift_type: MASTER_SHIFTS.SHIFT_MALAM,
          },
        ]
      );

      expect(shift.code).toBe('SHIFT_MALAM');
      expect(shift.is_overnight).toBe(true);
    });

    it('falls back to KANTOR_TETAP default shift when no assignments match', () => {
      const shift = resolveEffectiveShift('emp-unknown', undefined, undefined, '2026-10-22', []);
      expect(shift.code).toBe('KANTOR_TETAP');
    });
  });

  describe('Standard Office Schedule (KANTOR_TETAP: 07:30 - 16:00, 15m tolerance)', () => {
    const shift = MASTER_SHIFTS.KANTOR_TETAP;

    it('evaluates punch within 15m tolerance as on_time check_in', () => {
      // 07:42 WIB is within 07:30 + 15m = 07:45m
      const evalRes = evaluateDailyAttendance({
        employeeId: 'emp-tu-1',
        date: '2026-10-22',
        shift,
        punches: [
          { check_type: 'check_in', occurred_at: '2026-10-22T07:42:00+07:00' },
          { check_type: 'check_out', occurred_at: '2026-10-22T16:05:00+07:00' },
        ],
      });

      expect(evalRes.status).toBe('on_time');
      expect(evalRes.lateMinutes).toBe(0);
      expect(evalRes.earlyLeaveMinutes).toBe(0);
    });

    it('evaluates punch at 07:55 as late with 25 minutes late', () => {
      // 07:55 exceeds 07:45 tolerance -> late 25 mins from 07:30 start
      const evalRes = evaluateDailyAttendance({
        employeeId: 'emp-tu-1',
        date: '2026-10-22',
        shift,
        punches: [
          { check_type: 'check_in', occurred_at: '2026-10-22T07:55:00+07:00' },
          { check_type: 'check_out', occurred_at: '2026-10-22T16:10:00+07:00' },
        ],
      });

      expect(evalRes.status).toBe('late');
      expect(evalRes.lateMinutes).toBe(25);
    });

    it('evaluates punch out at 15:30 as early_leave with 30 minutes early', () => {
      const evalRes = evaluateDailyAttendance({
        employeeId: 'emp-tu-1',
        date: '2026-10-22',
        shift,
        punches: [
          { check_type: 'check_in', occurred_at: '2026-10-22T07:25:00+07:00' },
          { check_type: 'check_out', occurred_at: '2026-10-22T15:30:00+07:00' },
        ],
      });

      expect(evalRes.status).toBe('early_leave');
      expect(evalRes.earlyLeaveMinutes).toBe(30);
    });

    it('evaluates checkout at 17:30 as overtime (+90 minutes)', () => {
      const evalRes = evaluateDailyAttendance({
        employeeId: 'emp-tu-1',
        date: '2026-10-22',
        shift,
        punches: [
          { check_type: 'check_in', occurred_at: '2026-10-22T07:25:00+07:00' },
          { check_type: 'check_out', occurred_at: '2026-10-22T17:30:00+07:00' },
        ],
      });

      expect(evalRes.status).toBe('overtime');
      expect(evalRes.overtimeMinutes).toBe(90);
    });
  });

  describe('Teaching Schedule (JAM_MENGAJAR: 07:00 - 14:30, 10m tolerance)', () => {
    const shift = MASTER_SHIFTS.JAM_MENGAJAR;

    it('evaluates teacher on-time attendance', () => {
      const evalRes = evaluateDailyAttendance({
        employeeId: 'emp-guru-1',
        date: '2026-10-22',
        shift,
        punches: [
          { check_type: 'check_in', occurred_at: '2026-10-22T06:55:00+07:00' },
          { check_type: 'check_out', occurred_at: '2026-10-22T14:35:00+07:00' },
        ],
      });

      expect(evalRes.status).toBe('on_time');
      expect(evalRes.lateMinutes).toBe(0);
    });

    it('evaluates teacher arriving at 07:22 as late by 22 minutes', () => {
      const evalRes = evaluateDailyAttendance({
        employeeId: 'emp-guru-1',
        date: '2026-10-22',
        shift,
        punches: [
          { check_type: 'check_in', occurred_at: '2026-10-22T07:22:00+07:00' },
          { check_type: 'check_out', occurred_at: '2026-10-22T14:40:00+07:00' },
        ],
      });

      expect(evalRes.status).toBe('late');
      expect(evalRes.lateMinutes).toBe(22);
    });
  });

  describe('Midnight / Overnight Shift (SHIFT_MALAM: 22:00 - 06:00 next day)', () => {
    const shift = MASTER_SHIFTS.SHIFT_MALAM;

    it('correctly matches and calculates cross-midnight shift duration', () => {
      // Musyrif in at 21:55 on Day D, out at 06:05 on Day D+1
      const evalRes = evaluateDailyAttendance({
        employeeId: 'emp-musyrif-1',
        date: '2026-10-22',
        shift,
        punches: [
          { check_type: 'check_in', occurred_at: '2026-10-22T21:55:00+07:00' },
          { check_type: 'check_out', occurred_at: '2026-10-23T06:05:00+07:00' },
        ],
      });

      expect(evalRes.status).toBe('on_time');
      expect(evalRes.lateMinutes).toBe(0);
      expect(evalRes.earlyLeaveMinutes).toBe(0);
      // Raw: (1440 - 1315) + 365 = 125 + 365 = 490 mins - 60 break = 430 mins
      expect(evalRes.workDurationMinutes).toBe(430);
    });

    it('detects late arrival on midnight shift (e.g. punch at 22:30)', () => {
      const evalRes = evaluateDailyAttendance({
        employeeId: 'emp-musyrif-1',
        date: '2026-10-22',
        shift,
        punches: [
          { check_type: 'check_in', occurred_at: '2026-10-22T22:30:00+07:00' },
          { check_type: 'check_out', occurred_at: '2026-10-23T06:00:00+07:00' },
        ],
      });

      expect(evalRes.status).toBe('late');
      expect(evalRes.lateMinutes).toBe(30);
    });

    it('detects early departure on midnight shift (e.g. out at 05:15)', () => {
      const evalRes = evaluateDailyAttendance({
        employeeId: 'emp-musyrif-1',
        date: '2026-10-22',
        shift,
        punches: [
          { check_type: 'check_in', occurred_at: '2026-10-22T21:55:00+07:00' },
          { check_type: 'check_out', occurred_at: '2026-10-23T05:15:00+07:00' },
        ],
      });

      expect(evalRes.status).toBe('early_leave');
      expect(evalRes.earlyLeaveMinutes).toBe(45);
    });
  });

  describe('Flexible Schedule (FLEKSIBEL: Minimum 8 Work Hours)', () => {
    const shift = MASTER_SHIFTS.FLEKSIBEL;

    it('marks on_time when employee fulfills minimum 8 hours', () => {
      // In at 08:30, out at 17:45 -> 9h 15m - 1h break = 8h 15m >= 8h
      const evalRes = evaluateDailyAttendance({
        employeeId: 'emp-flex-1',
        date: '2026-10-22',
        shift,
        punches: [
          { check_type: 'check_in', occurred_at: '2026-10-22T08:30:00+07:00' },
          { check_type: 'check_out', occurred_at: '2026-10-22T17:45:00+07:00' },
        ],
      });

      expect(evalRes.status).toBe('on_time');
      expect(evalRes.earlyLeaveMinutes).toBe(0);
    });

    it('marks early_leave when employee works less than 8 hours', () => {
      // In at 09:00, out at 16:00 -> 7h - 1h break = 6h (120 minutes short)
      const evalRes = evaluateDailyAttendance({
        employeeId: 'emp-flex-1',
        date: '2026-10-22',
        shift,
        punches: [
          { check_type: 'check_in', occurred_at: '2026-10-22T09:00:00+07:00' },
          { check_type: 'check_out', occurred_at: '2026-10-22T16:00:00+07:00' },
        ],
      });

      expect(evalRes.status).toBe('early_leave');
      expect(evalRes.earlyLeaveMinutes).toBe(120);
    });
  });

  describe('Missing Pair (Lupa Check-out / Lupa Check-in / Alpa)', () => {
    const shift = MASTER_SHIFTS.KANTOR_TETAP;

    it('detects missing check-out when tap masuk exists but no tap pulang', () => {
      const evalRes = evaluateDailyAttendance({
        employeeId: 'emp-1',
        date: '2026-10-22',
        shift,
        punches: [{ check_type: 'check_in', occurred_at: '2026-10-22T07:20:00+07:00' }],
      });

      expect(evalRes.status).toBe('missing_checkout');
      expect(evalRes.isMissingCheckOut).toBe(true);
    });

    it('detects missing check-in when tap pulang exists but no tap masuk', () => {
      const evalRes = evaluateDailyAttendance({
        employeeId: 'emp-1',
        date: '2026-10-22',
        shift,
        punches: [{ check_type: 'check_out', occurred_at: '2026-10-22T16:05:00+07:00' }],
      });

      expect(evalRes.status).toBe('missing_checkin');
      expect(evalRes.isMissingCheckIn).toBe(true);
    });

    it('marks as absent (alpa) when no punches recorded', () => {
      const evalRes = evaluateDailyAttendance({
        employeeId: 'emp-1',
        date: '2026-10-22',
        shift,
        punches: [],
      });

      expect(evalRes.status).toBe('absent');
    });
  });

  describe('Approved Izin, Sakit, Cuti, and Dinas Luar Integration', () => {
    const shift = MASTER_SHIFTS.KANTOR_TETAP;

    it('properly recognizes approved Cuti Tahunan', () => {
      const evalRes = evaluateDailyAttendance({
        employeeId: 'emp-cuti-1',
        date: '2026-10-22',
        shift,
        punches: [],
        leaveOrPermit: { type: 'leave', reason: 'Cuti Tahunan Disetujui' },
      });

      expect(evalRes.status).toBe('leave');
      expect(evalRes.notes).toBe('Cuti Tahunan Disetujui');
      expect(evalRes.lateMinutes).toBe(0);
    });

    it('properly recognizes approved Dinas Luar (Business Trip)', () => {
      const evalRes = evaluateDailyAttendance({
        employeeId: 'emp-dinas-1',
        date: '2026-10-22',
        shift,
        punches: [],
        leaveOrPermit: { type: 'business_trip', reason: 'Mengawal kafilah santri musabaqah' },
      });

      expect(evalRes.status).toBe('business_trip');
      expect(evalRes.notes).toContain('musabaqah');
    });
  });

  describe('Attendance Overrides (Mandatory Reason & Audit Compliance)', () => {
    it('rejects override without reason as an audit policy violation', async () => {
      await expect(
        scheduleService.applyAttendanceOverride({
          employee_id: 'emp-uuid-ikhwan-a',
          institution_id: '11111111-1111-1111-1111-111111111111',
          date: '2026-10-22',
          override_type: 'hadir_manual',
          new_status: 'on_time',
          reason: '   ', // Empty whitespace reason
          approved_by: 'admin-hr-profile',
        })
      ).rejects.toThrow(/Alasan penyesuaian \(override reason\) wajib diisi/);
    });

    it('applies override with mandatory reason and changes attendance status', async () => {
      const res = await scheduleService.applyAttendanceOverride({
        employee_id: 'emp-uuid-ikhwan-c',
        institution_id: '11111111-1111-1111-1111-111111111111',
        date: '2026-10-22',
        override_type: 'lupa_checkout',
        new_status: 'on_time',
        reason: 'Pegawai lupa tap checkout karena lampu padam di kantor TU',
        approved_by: 'admin-hr-profile',
      });

      expect(res.success).toBe(true);
      expect(res.override.reason).toBe('Pegawai lupa tap checkout karena lampu padam di kantor TU');
      expect(res.override.new_status).toBe('on_time');

      // Check daily report reflects overridden status
      const dailyRows = await scheduleService.getDailyAttendanceReport({ date: '2026-10-22' });
      const salmanRow = dailyRows.find((r) => r.employeeId === 'emp-uuid-ikhwan-c');
      expect(salmanRow?.status).toBe('on_time');
      expect(salmanRow?.notes).toContain('lampu padam');
    });
  });

  describe('Monthly Attendance Report Aggregation', () => {
    it('aggregates daily attendance rows into monthly summary per employee', () => {
      const shift = MASTER_SHIFTS.KANTOR_TETAP;

      const evaluations = [
        evaluateDailyAttendance({
          employeeId: 'emp-1',
          date: '2026-10-01',
          shift,
          punches: [
            { check_type: 'check_in', occurred_at: '2026-10-01T07:25:00+07:00' },
            { check_type: 'check_out', occurred_at: '2026-10-01T16:05:00+07:00' },
          ],
        }),
        evaluateDailyAttendance({
          employeeId: 'emp-1',
          date: '2026-10-02',
          shift,
          punches: [
            { check_type: 'check_in', occurred_at: '2026-10-02T07:50:00+07:00' }, // Late 20m
            { check_type: 'check_out', occurred_at: '2026-10-02T16:05:00+07:00' },
          ],
        }),
        evaluateDailyAttendance({
          employeeId: 'emp-1',
          date: '2026-10-03',
          shift,
          punches: [],
          leaveOrPermit: { type: 'leave', reason: 'Cuti Tahunan' },
        }),
        evaluateDailyAttendance({
          employeeId: 'emp-1',
          date: '2026-10-04',
          shift,
          punches: [{ check_type: 'check_in', occurred_at: '2026-10-04T07:20:00+07:00' }], // Missing checkout
        }),
      ];

      const monthlyRow = aggregateMonthlyAttendance(
        {
          id: 'emp-1',
          employee_code: 'TY-IKH-001',
          full_name: 'Ustadz Ahmad Fauzi',
          branch: 'ikhwan',
          institutionId: '11111111-1111-1111-1111-111111111111',
          unitName: 'Tahfidz',
          positionName: 'Musyrif',
        },
        '2026-10',
        evaluations
      );

      expect(monthlyRow.totalWorkDays).toBe(4);
      expect(monthlyRow.presentDays).toBe(3); // 2 full + 1 missing checkout
      expect(monthlyRow.onTimeCount).toBe(1);
      expect(monthlyRow.lateCount).toBe(1);
      expect(monthlyRow.totalLateMinutes).toBe(20);
      expect(monthlyRow.leaveDays).toBe(1);
      expect(monthlyRow.missingCheckoutCount).toBe(1);
    });
  });
});
