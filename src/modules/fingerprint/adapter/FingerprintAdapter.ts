// src/modules/fingerprint/adapter/FingerprintAdapter.ts
// Abstract adapter interface for biometric fingerprint devices (Solution P208 LAN)

export interface DeviceConnectionConfig {
  ip: string;
  port?: number;
  timeoutMs?: number;
  commKey?: number; // Device communication key if applicable
}

export interface DeviceStatusInfo {
  online: boolean;
  firmwareVersion?: string;
  userCount?: number;
  logCount?: number;
  serialNumber?: string;
  lastPingMs: number;
}

export interface DeviceRawLog {
  transactionId: string;
  deviceUserId: string;
  occurredAt: string; // ISO 8601 string
  verificationMode: 'fingerprint' | 'password' | 'card' | 'other';
  rawHash?: string;
}

export interface FetchLogsResult {
  logs: DeviceRawLog[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface FingerprintAdapter {
  readonly vendor: string;
  readonly model: string;

  /**
   * Connect to the physical or simulated fingerprint terminal on LAN.
   */
  connect(config: DeviceConnectionConfig): Promise<boolean>;

  /**
   * Disconnect and release network socket / SDK resources.
   */
  disconnect(): Promise<void>;

  /**
   * Inspect current terminal status, responsiveness, and memory counters.
   */
  getDeviceStatus(): Promise<DeviceStatusInfo>;

  /**
   * Fetch attendance audit logs newer than the provided cursor.
   */
  fetchNewLogs(cursor: string | null, limit?: number): Promise<FetchLogsResult>;

  /**
   * Optional method to acknowledge or clear transaction logs on device if supported.
   */
  clearLogs?(logIds: string[]): Promise<boolean>;
}
