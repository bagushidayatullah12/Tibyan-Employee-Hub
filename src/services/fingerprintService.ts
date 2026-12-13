// src/services/fingerprintService.ts
// Service layer for Solution P208 device health, heartbeat, event ingestion, quarantine, and attendance

import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { isValidUuid } from '@/utils/uuid';
import {
  AttendanceRecord,
  FingerprintDevice,
  FingerprintMapping,
  GatewayHeartbeatPayload,
  GatewayIngestPayload,
  IngestResult,
  RawFingerprintEvent,
} from '@/types/fingerprint';
import { classifyPunch } from '@/utils/attendanceNormalizer';

// --- IN-MEMORY FALLBACK STORE FOR DEV / TEST SIMULATION ONLY ---

const MOCK_DEVICES: FingerprintDevice[] = import.meta.env.DEV ? [
  {
    id: 'a0000000-0000-0000-0000-000000000001',
    institution_id: '11111111-1111-1111-1111-111111111111',
    name: 'Solution P208 — Kampus Ikhwan',
    vendor: 'Solution',
    model: 'P208',
    local_identifier: 'p208-ikhwan-01',
    ip_address: '192.168.10.208',
    status: 'online',
    last_heartbeat: new Date().toISOString(),
    last_sync_at: new Date(Date.now() - 1000 * 60 * 3).toISOString(),
    pending_outbox_count: 0,
    dead_letter_count: 0,
    firmware_version: 'P208-FW-v2.1.04',
    metadata: { location: 'Pintu Utama Kantor TU Ikhwan', mac: '00:1A:79:B1:01:2A' },
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-10-22T08:00:00Z',
  },
  {
    id: 'b0000000-0000-0000-0000-000000000002',
    institution_id: '22222222-2222-2222-2222-222222222222',
    name: 'Solution P208 — Kampus Akhwat',
    vendor: 'Solution',
    model: 'P208',
    local_identifier: 'p208-akhwat-01',
    ip_address: '192.168.20.208',
    status: 'online',
    last_heartbeat: new Date().toISOString(),
    last_sync_at: new Date(Date.now() - 1000 * 60 * 5).toISOString(),
    pending_outbox_count: 0,
    dead_letter_count: 0,
    firmware_version: 'P208-FW-v2.1.04',
    metadata: { location: 'Pintu Utama Kantor TU Akhwat', mac: '00:1A:79:B1:02:3B' },
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-10-22T08:00:00Z',
  },
] : [];

const MOCK_MAPPINGS: FingerprintMapping[] = import.meta.env.DEV ? [
  {
    id: 'map-01',
    device_id: 'a0000000-0000-0000-0000-000000000001',
    device_user_id: '017',
    employee_id: 'emp-uuid-ikhwan-a',
    verified_at: '2026-01-15T08:00:00Z',
    notes: 'Ustadz Ahmad Fauzi (Musyrif)',
    created_at: '2026-01-15T08:00:00Z',
    updated_at: '2026-01-15T08:00:00Z',
    employee: {
      id: 'emp-uuid-ikhwan-a',
      employee_code: 'TY-IKH-001',
      full_name: 'Ustadz Ahmad Fauzi, Lc.',
      institution_id: '11111111-1111-1111-1111-111111111111',
    },
    device: {
      name: 'Solution P208 — Kampus Ikhwan',
      local_identifier: 'p208-ikhwan-01',
    },
  },
  {
    id: 'map-02',
    device_id: 'b0000000-0000-0000-0000-000000000002',
    device_user_id: '025',
    employee_id: 'emp-uuid-akhwat-a',
    verified_at: '2026-01-15T08:00:00Z',
    notes: 'Ustadzah Maryam (Guru Diniyah)',
    created_at: '2026-01-15T08:00:00Z',
    updated_at: '2026-01-15T08:00:00Z',
    employee: {
      id: 'emp-uuid-akhwat-a',
      employee_code: 'TY-AKH-001',
      full_name: 'Ustadzah Maryam, S.Pd.',
      institution_id: '22222222-2222-2222-2222-222222222222',
    },
    device: {
      name: 'Solution P208 — Kampus Akhwat',
      local_identifier: 'p208-akhwat-01',
    },
  },
] : [];

const MOCK_RAW_EVENTS: RawFingerprintEvent[] = import.meta.env.DEV ? [
  {
    id: 'raw-quarantine-01',
    device_id: 'a0000000-0000-0000-0000-000000000001',
    transaction_id: 'p208-tx-init-999',
    device_user_id: '999',
    occurred_at: new Date(Date.now() - 1000 * 60 * 15).toISOString(),
    raw_payload: { simulated: true, verification: 'fingerprint' },
    processing_status: 'quarantined',
    quarantine_reason: 'Unknown device_user_id: 999 not mapped to any employee',
    received_at: new Date(Date.now() - 1000 * 60 * 15).toISOString(),
    device: {
      name: 'Solution P208 — Kampus Ikhwan',
      local_identifier: 'p208-ikhwan-01',
      institution_id: '11111111-1111-1111-1111-111111111111',
    },
  },
] : [];

const MOCK_ATTENDANCE_RECORDS: AttendanceRecord[] = import.meta.env.DEV ? [
  {
    id: 'att-01',
    employee_id: 'emp-uuid-ikhwan-a',
    institution_id: '11111111-1111-1111-1111-111111111111',
    device_event_id: 'raw-01',
    date: new Date().toISOString().slice(0, 10),
    check_type: 'check_in',
    occurred_at: `${new Date().toISOString().slice(0, 10)}T06:48:12+07:00`,
    source: 'fingerprint',
    status: 'on_time',
    minutes_late: 0,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    employee: {
      id: 'emp-uuid-ikhwan-a',
      employee_code: 'TY-IKH-001',
      full_name: 'Ustadz Ahmad Fauzi, Lc.',
      institution_id: '11111111-1111-1111-1111-111111111111',
      department: 'Pendidikan & Kepengasuhan',
      position: 'Musyrif',
    },
  },
] : [];

// In test environments or when no remote Supabase is configured, use fast in-memory store
const useLiveSupabase = () =>
  !import.meta.env.DEV ||
  (typeof import.meta !== 'undefined' &&
    import.meta.env?.MODE !== 'test' &&
    isSupabaseConfigured());

export const fingerprintService = {
  /**
   * Fetch all registered Solution P208 terminals
   */
  async getDevices(institutionId?: string): Promise<FingerprintDevice[]> {
    if (useLiveSupabase() && supabase) {
      try {
        let query = supabase.from('fingerprint_devices').select('*').order('name');
        if (institutionId && isValidUuid(institutionId)) {
          query = query.eq('institution_id', institutionId);
        }
        const { data, error } = await query;
        if (!error && Array.isArray(data)) {
          return data as FingerprintDevice[];
        }
      } catch {
        // Production / live mode: never fall back to synthetic mock devices
      }
      return [];
    }
    if (!import.meta.env.DEV) return [];

    if (institutionId) {
      return MOCK_DEVICES.filter((d) => d.institution_id === institutionId);
    }
    return [...MOCK_DEVICES];
  },

  /**
   * Process and update gateway heartbeat
   */
  async recordHeartbeat(payload: GatewayHeartbeatPayload): Promise<{ success: boolean }> {
    if (useLiveSupabase() && supabase) {
      try {
        await supabase
          .from('fingerprint_devices')
          .update({
            status: 'online',
            last_heartbeat: payload.timestamp,
            firmware_version: payload.firmware_version,
            pending_outbox_count: payload.pending_outbox_count,
            dead_letter_count: payload.dead_letter_count,
            updated_at: new Date().toISOString(),
          })
          .eq('local_identifier', payload.local_identifier);
      } catch {
        // Fallback to mock
      }
    }

    const dev = MOCK_DEVICES.find(
      (d) => d.id === payload.device_id || d.local_identifier === payload.local_identifier
    );
    if (dev) {
      dev.status = 'online';
      dev.last_heartbeat = payload.timestamp;
      if (payload.firmware_version) dev.firmware_version = payload.firmware_version;
      dev.pending_outbox_count = payload.pending_outbox_count;
      dev.dead_letter_count = payload.dead_letter_count;
      dev.updated_at = new Date().toISOString();
    }
    return { success: true };
  },

  /**
   * Ingest batch of transactions pushed by the local gateway
   */
  async ingestGatewayEvents(payload: GatewayIngestPayload): Promise<IngestResult> {
    const devices = await this.getDevices();
    const device = devices.find(
      (d) => d.id === payload.device_id || d.local_identifier === payload.local_identifier
    );

    if (!device) {
      return {
        success: false,
        batch_id: payload.idempotency_key,
        processed_count: 0,
        quarantined_count: 0,
        duplicate_count: 0,
        errors: [`Unrecognized device: ${payload.device_id} / ${payload.local_identifier}`],
        cursor: payload.cursor,
      };
    }

    const mappings = await this.getMappings(device.id);
    let processedCount = 0;
    let quarantinedCount = 0;
    let duplicateCount = 0;
    const errors: string[] = [];

    for (const event of payload.events) {
      // 1. Check idempotency: Duplicate transaction check
      const isDuplicate = MOCK_RAW_EVENTS.some(
        (re) => re.device_id === device.id && re.transaction_id === event.transaction_id
      );

      if (isDuplicate) {
        duplicateCount++;
        continue;
      }

      // 2. Lookup mapping
      const mapping = mappings.find(
        (m) => m.device_id === device.id && m.device_user_id === event.device_user_id
      );

      if (mapping) {
        // Normalizes to attendance
        const punch = classifyPunch(event.occurred_at_local);
        const rawEventId = `raw-${Date.now()}-${event.transaction_id}`;

        const rawEvent: RawFingerprintEvent = {
          id: rawEventId,
          device_id: device.id,
          transaction_id: event.transaction_id,
          device_user_id: event.device_user_id,
          occurred_at: event.occurred_at_local,
          raw_payload: event.metadata || {},
          processing_status: 'processed',
          idempotency_key: payload.idempotency_key,
          received_at: new Date().toISOString(),
          processed_at: new Date().toISOString(),
          device: {
            name: device.name,
            local_identifier: device.local_identifier,
            institution_id: device.institution_id,
          },
        };
        MOCK_RAW_EVENTS.push(rawEvent);

        // Check if attendance record already exists for this date and check_type
        const existingAtt = MOCK_ATTENDANCE_RECORDS.find(
          (a) =>
            a.employee_id === mapping.employee_id &&
            a.date === punch.date &&
            a.check_type === punch.checkType
        );

        if (!existingAtt) {
          const newAtt: AttendanceRecord = {
            id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            employee_id: mapping.employee_id,
            institution_id: device.institution_id,
            device_event_id: rawEventId,
            date: punch.date,
            check_type: punch.checkType,
            occurred_at: event.occurred_at_local,
            source: 'fingerprint',
            status: punch.status,
            minutes_late: punch.minutesLate,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            employee: mapping.employee
              ? {
                  id: mapping.employee.id,
                  employee_code: mapping.employee.employee_code,
                  full_name: mapping.employee.full_name,
                  institution_id: mapping.employee.institution_id,
                }
              : undefined,
          };
          MOCK_ATTENDANCE_RECORDS.push(newAtt);
        }

        processedCount++;
      } else {
        // 3. UNKNOWN USER ID -> QUARANTINE!
        // Never automatically create an employee.
        const rawEvent: RawFingerprintEvent = {
          id: `raw-quarantine-${Date.now()}-${event.transaction_id}`,
          device_id: device.id,
          transaction_id: event.transaction_id,
          device_user_id: event.device_user_id,
          occurred_at: event.occurred_at_local,
          raw_payload: event.metadata || {},
          processing_status: 'quarantined',
          quarantine_reason: `Unknown device_user_id: ${event.device_user_id} not mapped to any employee`,
          idempotency_key: payload.idempotency_key,
          received_at: new Date().toISOString(),
          device: {
            name: device.name,
            local_identifier: device.local_identifier,
            institution_id: device.institution_id,
          },
        };
        MOCK_RAW_EVENTS.push(rawEvent);
        quarantinedCount++;
      }
    }

    // Update last sync on device
    device.last_sync_at = new Date().toISOString();
    device.pending_outbox_count = 0;

    return {
      success: errors.length === 0,
      batch_id: payload.idempotency_key,
      processed_count: processedCount,
      quarantined_count: quarantinedCount,
      duplicate_count: duplicateCount,
      errors,
      cursor: payload.cursor,
    };
  },

  /**
   * Fetch all quarantined raw events requiring admin resolution
   */
  async getQuarantinedEvents(institutionId?: string): Promise<RawFingerprintEvent[]> {
    if (useLiveSupabase() && supabase) {
      try {
        const { data, error } = await supabase
          .from('raw_fingerprint_events')
          .select('*, device:fingerprint_devices(name, local_identifier, institution_id)')
          .eq('processing_status', 'quarantined')
          .order('occurred_at', { ascending: false });
        if (!error && Array.isArray(data)) {
          const rows = data as unknown as RawFingerprintEvent[];
          if (institutionId) {
            return rows.filter((e) => e.device?.institution_id === institutionId);
          }
          return rows;
        }
      } catch {
        // Live mode never falls back to synthetic quarantine fixtures
      }
      return [];
    }
    if (!import.meta.env.DEV) return [];

    let list = MOCK_RAW_EVENTS.filter((e) => e.processing_status === 'quarantined');
    if (institutionId) {
      list = list.filter((e) => e.device?.institution_id === institutionId);
    }
    return [...list];
  },

  /**
   * Resolve a quarantined event by mapping its device_user_id to an employee
   */
  async resolveQuarantinedEvent(
    eventId: string,
    employeeId: string,
    employeeName: string,
    employeeCode: string,
    actorId?: string
  ): Promise<{ success: boolean; error?: string }> {
    const rawEvent = MOCK_RAW_EVENTS.find((e) => e.id === eventId);
    if (!rawEvent) {
      return { success: false, error: 'Raw event not found' };
    }

    // 1. Create mapping
    const newMapping: FingerprintMapping = {
      id: `map-${Date.now()}`,
      device_id: rawEvent.device_id,
      device_user_id: rawEvent.device_user_id,
      employee_id: employeeId,
      verified_at: new Date().toISOString(),
      verified_by: actorId,
      notes: `Mapped from quarantine for event ${rawEvent.transaction_id}`,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      employee: {
        id: employeeId,
        employee_code: employeeCode,
        full_name: employeeName,
        institution_id: rawEvent.device?.institution_id || '11111111-1111-1111-1111-111111111111',
      },
    };
    MOCK_MAPPINGS.push(newMapping);

    // 2. Mark raw event as processed
    rawEvent.processing_status = 'processed';
    rawEvent.quarantine_reason = null;
    rawEvent.processed_at = new Date().toISOString();

    // 3. Generate attendance record
    const punch = classifyPunch(rawEvent.occurred_at);
    const newAtt: AttendanceRecord = {
      id: `att-${Date.now()}`,
      employee_id: employeeId,
      institution_id: rawEvent.device?.institution_id || '11111111-1111-1111-1111-111111111111',
      device_event_id: rawEvent.id,
      date: punch.date,
      check_type: punch.checkType,
      occurred_at: rawEvent.occurred_at,
      source: 'fingerprint',
      status: punch.status,
      minutes_late: punch.minutesLate,
      notes: 'Resolved from quarantined raw event',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      employee: {
        id: employeeId,
        employee_code: employeeCode,
        full_name: employeeName,
        institution_id: rawEvent.device?.institution_id || '11111111-1111-1111-1111-111111111111',
      },
    };
    MOCK_ATTENDANCE_RECORDS.push(newAtt);

    return { success: true };
  },

  /**
   * Get employee mappings
   */
  async getMappings(deviceId?: string): Promise<FingerprintMapping[]> {
    if (useLiveSupabase() && supabase) {
      try {
        let query = supabase
          .from('fingerprint_employee_mappings')
          .select(
            '*, employee:employees(id, employee_code, full_name, institution_id), device:fingerprint_devices(name, local_identifier)'
          );
        if (deviceId && isValidUuid(deviceId)) {
          query = query.eq('device_id', deviceId);
        }
        const { data, error } = await query;
        if (!error && Array.isArray(data)) {
          return data as unknown as FingerprintMapping[];
        }
      } catch {
        // Live mode never falls back to synthetic mappings
      }
      return [];
    }
    if (!import.meta.env.DEV) return [];

    if (deviceId) {
      return MOCK_MAPPINGS.filter((m) => m.device_id === deviceId);
    }
    return [...MOCK_MAPPINGS];
  },

  /**
   * Create or update device user ID mapping
   */
  async createMapping(mapping: Omit<FingerprintMapping, 'id' | 'created_at' | 'updated_at'>): Promise<FingerprintMapping> {
    const existingIdx = MOCK_MAPPINGS.findIndex(
      (m) => m.device_id === mapping.device_id && m.device_user_id === mapping.device_user_id
    );

    const now = new Date().toISOString();
    if (existingIdx !== -1) {
      MOCK_MAPPINGS[existingIdx] = {
        ...MOCK_MAPPINGS[existingIdx],
        ...mapping,
        updated_at: now,
      };
      return MOCK_MAPPINGS[existingIdx];
    } else {
      const created: FingerprintMapping = {
        ...mapping,
        id: `map-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        created_at: now,
        updated_at: now,
      };
      MOCK_MAPPINGS.push(created);
      return created;
    }
  },

  /**
   * Query normalized attendance records
   */
  async getAttendanceRecords(filter?: {
    date?: string;
    institution_id?: string;
    employee_id?: string;
    status?: string;
  }): Promise<AttendanceRecord[]> {
    if (useLiveSupabase() && supabase) {
      try {
        let query = supabase
          .from('attendance_records')
          .select('*, employee:employees(id, employee_code, full_name, institution_id)')
          .order('occurred_at', { ascending: false });
        if (filter?.date) {
          query = query.eq('date', filter.date);
        }
        if (filter?.institution_id && isValidUuid(filter.institution_id)) {
          query = query.eq('institution_id', filter.institution_id);
        }
        if (filter?.employee_id && isValidUuid(filter.employee_id)) {
          query = query.eq('employee_id', filter.employee_id);
        }
        if (filter?.status) {
          query = query.eq('status', filter.status);
        }
        const { data, error } = await query;
        if (!error && Array.isArray(data)) {
          return data as unknown as AttendanceRecord[];
        }
      } catch {
        // Live mode never falls back to synthetic attendance records
      }
      return [];
    }
    if (!import.meta.env.DEV) return [];

    let list = [...MOCK_ATTENDANCE_RECORDS];
    if (filter?.date) {
      list = list.filter((r) => r.date === filter.date);
    }
    if (filter?.institution_id) {
      list = list.filter((r) => r.institution_id === filter.institution_id);
    }
    if (filter?.employee_id) {
      list = list.filter((r) => r.employee_id === filter.employee_id);
    }
    if (filter?.status) {
      list = list.filter((r) => r.status === filter.status);
    }
    return list.sort((a, b) => b.occurred_at.localeCompare(a.occurred_at));
  },

  /**
   * Reset mock data for test suites
   */
  _resetMockStore(): void {
    MOCK_RAW_EVENTS.length = 0;
    MOCK_ATTENDANCE_RECORDS.length = 0;
    MOCK_MAPPINGS.length = 0;
    MOCK_DEVICES.forEach((d) => {
      d.status = 'online';
      d.pending_outbox_count = 0;
      d.dead_letter_count = 0;
      d.last_heartbeat = null;
      d.last_sync_at = null;
    });
  },
};
