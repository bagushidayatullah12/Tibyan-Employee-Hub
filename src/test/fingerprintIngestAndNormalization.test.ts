// src/test/fingerprintIngestAndNormalization.test.ts
// Unit & Integration tests for fingerprint ingestion, idempotency, quarantine, and attendance normalization

import { describe, it, expect, beforeEach } from 'vitest';
import { fingerprintService } from '../services/fingerprintService';
import {
  classifyPunch,
  isDuplicatePunch,
  DEFAULT_SCHEDULE_POLICY,
} from '../utils/attendanceNormalizer';

describe('Attendance Normalization & Gateway Ingestion Pipeline', () => {
  beforeEach(() => {
    fingerprintService._resetMockStore();

    // Setup initial test mappings
    void fingerprintService.createMapping({
      device_id: 'a0000000-0000-0000-0000-000000000001',
      device_user_id: '017',
      employee_id: 'emp-uuid-ikhwan-a',
      verified_at: '2026-01-01T00:00:00Z',
      notes: 'Ustadz Ahmad Fauzi',
      employee: {
        id: 'emp-uuid-ikhwan-a',
        employee_code: 'TY-IKH-001',
        full_name: 'Ustadz Ahmad Fauzi, Lc.',
        institution_id: '11111111-1111-1111-1111-111111111111',
      },
    });
  });

  describe('Attendance Normalizer (classifyPunch & isDuplicatePunch)', () => {
    it('classifies morning punch before 07:00 as on_time check_in', () => {
      // 06:45:00 local time
      const result = classifyPunch('2026-10-22T06:45:00+07:00');
      expect(result.checkType).toBe('check_in');
      expect(result.status).toBe('on_time');
      expect(result.minutesLate).toBe(0);
      expect(result.date).toBe('2026-10-22');
    });

    it('classifies morning punch at exactly 07:00 as on_time check_in', () => {
      const result = classifyPunch('2026-10-22T07:00:00+07:00');
      expect(result.checkType).toBe('check_in');
      expect(result.status).toBe('on_time');
      expect(result.minutesLate).toBe(0);
    });

    it('classifies morning punch at 07:35 as late check_in with 35 minutes late', () => {
      const result = classifyPunch('2026-10-22T07:35:00+07:00');
      expect(result.checkType).toBe('check_in');
      expect(result.status).toBe('late');
      expect(result.minutesLate).toBe(35);
    });

    it('classifies afternoon punch after 16:00 as on_time check_out', () => {
      const result = classifyPunch('2026-10-22T16:05:00+07:00');
      expect(result.checkType).toBe('check_out');
      expect(result.status).toBe('on_time');
      expect(result.minutesLate).toBe(0);
    });

    it('classifies afternoon punch before 16:00 as early_leave check_out', () => {
      const result = classifyPunch('2026-10-22T15:20:00+07:00');
      expect(result.checkType).toBe('check_out');
      expect(result.status).toBe('early_leave');
      expect(result.minutesLate).toBe(0);
    });

    it('detects duplicate punches within 2 minutes threshold window', () => {
      const punch1 = '2026-10-22T06:55:00+07:00';
      const punch2 = '2026-10-22T06:56:15+07:00'; // 1m 15s later -> duplicate
      const punch3 = '2026-10-22T07:05:00+07:00'; // 10m later -> not duplicate

      expect(isDuplicatePunch(punch1, punch2, DEFAULT_SCHEDULE_POLICY.duplicateWindowMinutes)).toBe(
        true
      );
      expect(isDuplicatePunch(punch1, punch3, DEFAULT_SCHEDULE_POLICY.duplicateWindowMinutes)).toBe(
        false
      );
    });
  });

  describe('Gateway Event Ingestion (Idempotency, Quarantine & Mapping)', () => {
    it('rejects ingest payload from an unrecognized device ID', async () => {
      const res = await fingerprintService.ingestGatewayEvents({
        device_id: 'unknown-device-999',
        local_identifier: 'unknown-p208',
        cursor: 'c-1',
        idempotency_key: 'batch-err-01',
        events: [
          {
            transaction_id: 'tx-1',
            device_user_id: '017',
            occurred_at_local: '2026-10-22T06:50:00+07:00',
            verification: 'fingerprint',
          },
        ],
      });

      expect(res.success).toBe(false);
      expect(res.errors[0]).toContain('Unrecognized device');
    });

    it('processes mapped employee event and generates normalized attendance record', async () => {
      const res = await fingerprintService.ingestGatewayEvents({
        device_id: 'a0000000-0000-0000-0000-000000000001',
        local_identifier: 'p208-ikhwan-01',
        cursor: 'c-100',
        idempotency_key: 'batch-100',
        events: [
          {
            transaction_id: 'tx-ingest-01',
            device_user_id: '017', // Mapped to Ustadz Ahmad Fauzi
            occurred_at_local: '2026-10-22T06:48:00+07:00',
            verification: 'fingerprint',
          },
        ],
      });

      expect(res.success).toBe(true);
      expect(res.processed_count).toBe(1);
      expect(res.quarantined_count).toBe(0);
      expect(res.duplicate_count).toBe(0);

      const records = await fingerprintService.getAttendanceRecords({ date: '2026-10-22' });
      expect(records.length).toBe(1);
      expect(records[0].employee_id).toBe('emp-uuid-ikhwan-a');
      expect(records[0].check_type).toBe('check_in');
      expect(records[0].status).toBe('on_time');
      expect(records[0].minutes_late).toBe(0);
    });

    it('guarantees idempotency: duplicate transaction_id is ignored and does not duplicate attendance', async () => {
      const payload = {
        device_id: 'a0000000-0000-0000-0000-000000000001',
        local_identifier: 'p208-ikhwan-01',
        cursor: 'c-200',
        idempotency_key: 'batch-200',
        events: [
          {
            transaction_id: 'tx-idempotent-01',
            device_user_id: '017',
            occurred_at_local: '2026-10-22T06:50:00+07:00',
            verification: 'fingerprint' as const,
          },
        ],
      };

      // Ingest 1st time
      const res1 = await fingerprintService.ingestGatewayEvents(payload);
      expect(res1.processed_count).toBe(1);
      expect(res1.duplicate_count).toBe(0);

      // Ingest 2nd time (e.g. gateway network retry)
      const res2 = await fingerprintService.ingestGatewayEvents(payload);
      expect(res2.processed_count).toBe(0);
      expect(res2.duplicate_count).toBe(1);

      // Attendance records count remains 1
      const records = await fingerprintService.getAttendanceRecords({ date: '2026-10-22' });
      expect(records.length).toBe(1);
    });

    it('quarantines unknown device_user_id without automatically creating an employee', async () => {
      const res = await fingerprintService.ingestGatewayEvents({
        device_id: 'a0000000-0000-0000-0000-000000000001',
        local_identifier: 'p208-ikhwan-01',
        cursor: 'c-300',
        idempotency_key: 'batch-300',
        events: [
          {
            transaction_id: 'tx-unknown-pin-999',
            device_user_id: '999', // Unknown ID
            occurred_at_local: '2026-10-22T07:15:00+07:00',
            verification: 'fingerprint',
          },
        ],
      });

      expect(res.success).toBe(true);
      expect(res.processed_count).toBe(0);
      expect(res.quarantined_count).toBe(1);

      // Verify quarantine list
      const quarantined = await fingerprintService.getQuarantinedEvents();
      expect(quarantined.length).toBe(1);
      expect(quarantined[0].device_user_id).toBe('999');
      expect(quarantined[0].processing_status).toBe('quarantined');
      expect(quarantined[0].quarantine_reason).toContain('Unknown device_user_id: 999');

      // Attendance record must NOT be created
      const records = await fingerprintService.getAttendanceRecords({ date: '2026-10-22' });
      expect(records.length).toBe(0);
    });

    it('resolves quarantined event when mapped to an employee by admin', async () => {
      // 1. Ingest unknown event
      await fingerprintService.ingestGatewayEvents({
        device_id: 'a0000000-0000-0000-0000-000000000001',
        local_identifier: 'p208-ikhwan-01',
        cursor: 'c-400',
        idempotency_key: 'batch-400',
        events: [
          {
            transaction_id: 'tx-resolve-me-777',
            device_user_id: '777',
            occurred_at_local: '2026-10-22T06:55:00+07:00',
            verification: 'fingerprint',
          },
        ],
      });

      const quarantinedBefore = await fingerprintService.getQuarantinedEvents();
      expect(quarantinedBefore.length).toBe(1);
      const targetEvent = quarantinedBefore[0];

      // 2. Admin maps PIN 777 to Ustadz Ridwan
      const resolveResult = await fingerprintService.resolveQuarantinedEvent(
        targetEvent.id,
        'emp-uuid-ikhwan-b',
        'Ustadz Ridwan Hakim, M.Pd.',
        'TY-IKH-002',
        'admin-hr-profile-id'
      );
      expect(resolveResult.success).toBe(true);

      // 3. Quarantined list is now empty
      const quarantinedAfter = await fingerprintService.getQuarantinedEvents();
      expect(quarantinedAfter.length).toBe(0);

      // 4. Attendance record is now created and normalized
      const records = await fingerprintService.getAttendanceRecords({ date: '2026-10-22' });
      expect(records.length).toBe(1);
      expect(records[0].employee?.full_name).toBe('Ustadz Ridwan Hakim, M.Pd.');
      expect(records[0].status).toBe('on_time');
    });

    it('records heartbeat and updates device online status', async () => {
      const hbRes = await fingerprintService.recordHeartbeat({
        device_id: 'a0000000-0000-0000-0000-000000000001',
        local_identifier: 'p208-ikhwan-01',
        timestamp: '2026-10-22T08:00:00Z',
        firmware_version: 'P208-FW-v2.1.04',
        pending_outbox_count: 3,
        dead_letter_count: 0,
      });

      expect(hbRes.success).toBe(true);

      const devices = await fingerprintService.getDevices();
      const dev = devices.find((d) => d.local_identifier === 'p208-ikhwan-01');
      expect(dev?.status).toBe('online');
      expect(dev?.last_heartbeat).toBe('2026-10-22T08:00:00Z');
      expect(dev?.pending_outbox_count).toBe(3);
    });
  });
});
