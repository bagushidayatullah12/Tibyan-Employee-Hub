// src/modules/fingerprint/adapter/RealSolutionP208Adapter.ts
// Production Solution P208 physical LAN terminal adapter skeleton.
//
// STATUS: BLOCKED_AWAITING_VENDOR_SDK
//
// NOTE PER AGENTS.MD & ADR-003:
// "JANGAN mengarang endpoint, port, SDK method, payload, atau autentikasi Solution P208.
//  Jika dokumentasi vendor belum tersedia, selesaikan mock adapter dan tandai adapter nyata sebagai blocked."
//
// Required vendor materials before unblocking:
// 1. Official Solution P208 communication protocol manual or C#/C/Node native pull SDK.
// 2. Verified default port (e.g. 4370 or vendor custom port) and packet encryption format.
// 3. User enrollment and attendance transaction binary/JSON structure.
// 4. Verification test against physical test device in isolated test LAN.

import {
  DeviceConnectionConfig,
  DeviceStatusInfo,
  FetchLogsResult,
  FingerprintAdapter,
} from './FingerprintAdapter';

export class VendorProtocolNotAvailableError extends Error {
  constructor(message?: string) {
    super(
      message ||
        'Solution P208 physical LAN adapter is BLOCKED pending vendor SDK/API protocol documentation. ' +
        'In accordance with project safety guidelines, endpoints and protocols are not guessed. ' +
        'Please use MockSolutionP208Adapter for automated testing and development.'
    );
    this.name = 'VendorProtocolNotAvailableError';
  }
}

export class RealSolutionP208Adapter implements FingerprintAdapter {
  readonly vendor = 'Solution';
  readonly model = 'P208';
  readonly isBlocked: boolean = true;

  async connect(_config: DeviceConnectionConfig): Promise<boolean> {
    throw new VendorProtocolNotAvailableError(
      `Cannot connect to Solution P208 at ${_config.ip}: physical LAN protocol is blocked pending vendor documentation.`
    );
  }

  async disconnect(): Promise<void> {
    // No-op for blocked adapter
  }

  async getDeviceStatus(): Promise<DeviceStatusInfo> {
    throw new VendorProtocolNotAvailableError();
  }

  async fetchNewLogs(_cursor: string | null, _limit?: number): Promise<FetchLogsResult> {
    throw new VendorProtocolNotAvailableError();
  }

  async clearLogs?(_logIds: string[]): Promise<boolean> {
    throw new VendorProtocolNotAvailableError();
  }
}
