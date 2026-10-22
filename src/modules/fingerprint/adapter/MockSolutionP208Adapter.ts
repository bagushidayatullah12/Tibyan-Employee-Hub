// src/modules/fingerprint/adapter/MockSolutionP208Adapter.ts
// In-memory simulation adapter for Solution P208 fingerprint terminal testing

import {
  DeviceConnectionConfig,
  DeviceRawLog,
  DeviceStatusInfo,
  FetchLogsResult,
  FingerprintAdapter,
} from './FingerprintAdapter';

export class MockSolutionP208Adapter implements FingerprintAdapter {
  readonly vendor = 'Solution';
  readonly model = 'P208';

  private connected: boolean = false;
  private isForceOffline: boolean = false;
  private failureMode: boolean = false;
  private failureMessage: string = 'Connection refused by mock terminal';
  private storedLogs: DeviceRawLog[] = [];
  private currentConfig: DeviceConnectionConfig | null = null;
  private firmwareVersion: string = 'P208-FW-v2.1.04';
  private serialNumber: string = 'SOL-P208-IKH-0091';

  constructor(initialLogs: DeviceRawLog[] = []) {
    this.storedLogs = [...initialLogs];
  }

  async connect(config: DeviceConnectionConfig): Promise<boolean> {
    if (this.isForceOffline) {
      this.connected = false;
      throw new Error(`LAN unreachable: Cannot connect to Solution P208 at ${config.ip}:${config.port || 4370}`);
    }

    if (this.failureMode) {
      this.connected = false;
      throw new Error(this.failureMessage);
    }

    this.currentConfig = config;
    this.connected = true;
    return true;
  }

  async disconnect(): Promise<void> {
    this.connected = false;
  }

  async getDeviceStatus(): Promise<DeviceStatusInfo> {
    const startTime = performance.now();

    if (!this.connected || this.isForceOffline) {
      return {
        online: false,
        firmwareVersion: undefined,
        userCount: 0,
        logCount: 0,
        serialNumber: undefined,
        lastPingMs: Math.round(performance.now() - startTime),
      };
    }

    if (this.failureMode) {
      throw new Error(this.failureMessage);
    }

    return {
      online: true,
      firmwareVersion: this.firmwareVersion,
      userCount: 140,
      logCount: this.storedLogs.length,
      serialNumber: this.serialNumber,
      lastPingMs: Math.max(1, Math.round(performance.now() - startTime)),
    };
  }

  async fetchNewLogs(cursor: string | null, limit: number = 50): Promise<FetchLogsResult> {
    if (!this.connected || this.isForceOffline) {
      throw new Error('Device is offline or disconnected');
    }

    if (this.failureMode) {
      throw new Error(this.failureMessage);
    }

    let startIndex = 0;
    if (cursor) {
      const foundIdx = this.storedLogs.findIndex((log) => log.transactionId === cursor);
      if (foundIdx !== -1) {
        startIndex = foundIdx + 1;
      }
    }

    const slice = this.storedLogs.slice(startIndex, startIndex + limit);
    const hasMore = startIndex + limit < this.storedLogs.length;
    const nextCursor = slice.length > 0 ? slice[slice.length - 1].transactionId : cursor;

    return {
      logs: slice,
      nextCursor,
      hasMore,
    };
  }

  async clearLogs(logIds: string[]): Promise<boolean> {
    if (!this.connected) throw new Error('Not connected');
    const set = new Set(logIds);
    this.storedLogs = this.storedLogs.filter((log) => !set.has(log.transactionId));
    return true;
  }

  // --- Testing & Simulation Control Methods ---

  simulateLog(log: DeviceRawLog): void {
    this.storedLogs.push(log);
  }

  simulateBulkLogs(logs: DeviceRawLog[]): void {
    this.storedLogs.push(...logs);
  }

  setForceOffline(offline: boolean): void {
    this.isForceOffline = offline;
    if (offline) {
      this.connected = false;
    }
  }

  setFailureMode(fail: boolean, message?: string): void {
    this.failureMode = fail;
    if (message) this.failureMessage = message;
  }

  reset(): void {
    this.connected = false;
    this.isForceOffline = false;
    this.failureMode = false;
    this.storedLogs = [];
    this.currentConfig = null;
  }

  isConnected(): boolean {
    return this.connected;
  }

  getConfig(): DeviceConnectionConfig | null {
    return this.currentConfig;
  }

  getLogCount(): number {
    return this.storedLogs.length;
  }
}
