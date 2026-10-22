// src/types/fingerprint.ts
// Solution P208 Fingerprint Gateway & Attendance Domain Types

export type DeviceStatus = 'online' | 'offline' | 'warning' | 'maintenance';

export interface FingerprintDevice {
  id: string;
  institution_id: string;
  name: string;
  vendor: string;
  model: string;
  local_identifier: string;
  ip_address: string | null;
  status: DeviceStatus;
  api_key_hash?: string | null;
  last_heartbeat: string | null;
  last_sync_at: string | null;
  pending_outbox_count: number;
  dead_letter_count: number;
  firmware_version: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface FingerprintMapping {
  id: string;
  device_id: string;
  device_user_id: string;
  employee_id: string;
  verified_at: string;
  verified_by?: string | null;
  notes?: string | null;
  created_at: string;
  updated_at: string;
  employee?: {
    id: string;
    employee_code: string;
    full_name: string;
    institution_id: string;
  };
  device?: {
    name: string;
    local_identifier: string;
  };
}

export type RawEventProcessingStatus = 'pending' | 'processed' | 'quarantined' | 'duplicate' | 'error';

export interface RawFingerprintEvent {
  id: string;
  device_id: string;
  transaction_id: string;
  device_user_id: string;
  occurred_at: string;
  raw_payload: Record<string, unknown>;
  processing_status: RawEventProcessingStatus;
  quarantine_reason?: string | null;
  idempotency_key?: string | null;
  received_at: string;
  processed_at?: string | null;
  device?: {
    name: string;
    local_identifier: string;
    institution_id: string;
  };
}

export type AttendanceCheckType = 'check_in' | 'check_out' | 'break_out' | 'break_in' | 'overtime_in' | 'overtime_out';
export type AttendanceStatus = 'on_time' | 'late' | 'early_leave' | 'overtime' | 'unmatched';
export type AttendanceSource = 'fingerprint' | 'manual_adjustment' | 'mobile_gps';

export interface AttendanceRecord {
  id: string;
  employee_id: string;
  institution_id: string;
  device_event_id?: string | null;
  date: string; // YYYY-MM-DD
  check_type: AttendanceCheckType;
  occurred_at: string; // ISO 8601
  source: AttendanceSource;
  status: AttendanceStatus;
  minutes_late: number;
  notes?: string | null;
  created_at: string;
  updated_at: string;
  employee?: {
    id: string;
    employee_code: string;
    full_name: string;
    institution_id: string;
    department?: string;
    position?: string;
  };
}

export interface GatewayTransaction {
  transaction_id: string;
  device_user_id: string;
  occurred_at_local: string;
  verification: 'fingerprint' | 'password' | 'card' | 'other';
  raw_hash?: string;
  metadata?: Record<string, unknown>;
}

export interface GatewayHeartbeatPayload {
  device_id: string;
  local_identifier: string;
  timestamp: string;
  firmware_version?: string;
  pending_outbox_count: number;
  dead_letter_count: number;
  last_error?: string | null;
}

export interface GatewayIngestPayload {
  device_id: string;
  local_identifier: string;
  gateway_token?: string;
  cursor: string;
  idempotency_key: string;
  events: GatewayTransaction[];
}

export interface IngestResult {
  success: boolean;
  batch_id: string;
  processed_count: number;
  quarantined_count: number;
  duplicate_count: number;
  errors: string[];
  cursor: string;
}
