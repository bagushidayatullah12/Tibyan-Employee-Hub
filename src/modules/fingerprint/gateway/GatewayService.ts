// src/modules/fingerprint/gateway/GatewayService.ts
// Gateway service coordinator for Solution P208 local terminal integration

import { GatewayHeartbeatPayload, GatewayIngestPayload, IngestResult } from '@/types/fingerprint';
import { FingerprintAdapter } from '../adapter/FingerprintAdapter';
import { LocalOutbox, OutboxConfig } from './LocalOutbox';

export interface GatewayServiceConfig {
  deviceId: string;
  localIdentifier: string;
  institutionId: string;
  branch: 'ikhwan' | 'akhwat';
  deviceIp: string;
  devicePort?: number;
  gatewaySecret?: string;
  pollIntervalMs?: number;
  heartbeatIntervalMs?: number;
  outboxConfig?: OutboxConfig;
}

export type IngestDispatcher = (payload: GatewayIngestPayload) => Promise<IngestResult>;
export type HeartbeatDispatcher = (payload: GatewayHeartbeatPayload) => Promise<{ success: boolean }>;

export class GatewayService {
  private config: GatewayServiceConfig;
  private adapter: FingerprintAdapter;
  private outbox: LocalOutbox;
  private isRunning: boolean = false;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;

  private ingestDispatcher: IngestDispatcher | null = null;
  private heartbeatDispatcher: HeartbeatDispatcher | null = null;

  private lastSyncAt: string | null = null;
  private lastHeartbeatAt: string | null = null;
  private lastError: string | null = null;

  constructor(
    config: GatewayServiceConfig,
    adapter: FingerprintAdapter,
    outbox?: LocalOutbox
  ) {
    this.config = {
      pollIntervalMs: 60000,
      heartbeatIntervalMs: 60000,
      devicePort: 4370,
      ...config,
    };
    this.adapter = adapter;
    this.outbox = outbox || new LocalOutbox(config.deviceId, config.outboxConfig);
  }

  setIngestDispatcher(dispatcher: IngestDispatcher): void {
    this.ingestDispatcher = dispatcher;
  }

  setHeartbeatDispatcher(dispatcher: HeartbeatDispatcher): void {
    this.heartbeatDispatcher = dispatcher;
  }

  getOutbox(): LocalOutbox {
    return this.outbox;
  }

  getAdapter(): FingerprintAdapter {
    return this.adapter;
  }

  getConfig(): GatewayServiceConfig {
    return { ...this.config };
  }

  async start(): Promise<boolean> {
    if (this.isRunning) return true;

    try {
      await this.adapter.connect({
        ip: this.config.deviceIp,
        port: this.config.devicePort,
      });

      this.isRunning = true;
      this.lastError = null;

      // Start periodic background polling & heartbeat
      this.pollTimer = setInterval(() => {
        void this.pollAndSync();
      }, this.config.pollIntervalMs);

      this.heartbeatTimer = setInterval(() => {
        void this.sendHeartbeatOnce();
      }, this.config.heartbeatIntervalMs);

      // Trigger immediate first heartbeat & poll
      await this.sendHeartbeatOnce();
      await this.pollAndSync();

      return true;
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      this.lastError = `Failed to start gateway: ${errMsg}`;
      return false;
    }
  }

  async stop(): Promise<void> {
    this.isRunning = false;

    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }

    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }

    await this.adapter.disconnect();
  }

  /**
   * Polls terminal for new events and syncs outbox if items exist.
   */
  async pollAndSync(): Promise<{ polled: number; synced: number }> {
    const polled = await this.pollOnce();
    const synced = await this.syncOutboxOnce();
    return { polled, synced };
  }

  /**
   * Step 1: Poll terminal adapter for logs newer than current cursor.
   */
  async pollOnce(): Promise<number> {
    try {
      const currentCursor = this.outbox.getCursor();
      const result = await this.adapter.fetchNewLogs(currentCursor);

      if (result.logs.length > 0) {
        const enqueued = this.outbox.enqueueBatch(result.logs);
        return enqueued;
      }
      return 0;
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      this.lastError = `Poll error: ${errMsg}`;
      return 0;
    }
  }

  /**
   * Step 2: Push pending outbox batches to server ingestion endpoint.
   */
  async syncOutboxOnce(): Promise<number> {
    if (!this.ingestDispatcher) {
      return 0;
    }

    const batch = this.outbox.getPendingBatch();
    if (batch.length === 0) {
      return 0;
    }

    const transactionIds = batch.map((item) => item.transactionId);

    try {
      const payload: GatewayIngestPayload = {
        device_id: this.config.deviceId,
        local_identifier: this.config.localIdentifier,
        gateway_token: this.config.gatewaySecret,
        cursor: this.outbox.getCursor() || '',
        idempotency_key: `batch-${Date.now()}-${
          typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function'
            ? globalThis.crypto.randomUUID().slice(0, 12)
            : Math.random().toString(36).slice(2, 9)
        }`,
        events: batch.map((item) => ({
          transaction_id: item.transactionId,
          device_user_id: item.deviceUserId,
          occurred_at_local: item.occurredAtLocal,
          verification: item.verification,
          raw_hash: item.rawHash,
          metadata: item.rawPayload,
        })),
      };

      const result = await this.ingestDispatcher(payload);

      if (result.success) {
        this.outbox.acknowledgeBatch(transactionIds);
        this.lastSyncAt = new Date().toISOString();
        return batch.length;
      } else {
        const reason = result.errors.length > 0 ? result.errors.join(', ') : 'Ingestion returned unsuccessful';
        this.outbox.markBatchFailure(transactionIds, reason);
        this.lastError = reason;
        return 0;
      }
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      this.outbox.markBatchFailure(transactionIds, errMsg);
      this.lastError = `Sync failure: ${errMsg}`;
      return 0;
    }
  }

  /**
   * Step 3: Send gateway heartbeat with status and queue counts.
   */
  async sendHeartbeatOnce(): Promise<boolean> {
    if (!this.heartbeatDispatcher) {
      return false;
    }

    try {
      const stats = this.outbox.getStats();
      const statusInfo = await this.adapter.getDeviceStatus().catch(() => ({
        online: false,
        firmwareVersion: undefined,
        lastPingMs: 0,
      }));

      const payload: GatewayHeartbeatPayload = {
        device_id: this.config.deviceId,
        local_identifier: this.config.localIdentifier,
        timestamp: new Date().toISOString(),
        firmware_version: statusInfo.firmwareVersion,
        pending_outbox_count: stats.pending,
        dead_letter_count: stats.deadLetter,
        last_error: this.lastError,
      };

      const res = await this.heartbeatDispatcher(payload);
      if (res.success) {
        this.lastHeartbeatAt = payload.timestamp;
      }
      return res.success;
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      this.lastError = `Heartbeat error: ${errMsg}`;
      return false;
    }
  }

  async getHealth(): Promise<{
    isRunning: boolean;
    deviceOnline: boolean;
    lastSyncAt: string | null;
    lastHeartbeatAt: string | null;
    outboxStats: ReturnType<LocalOutbox['getStats']>;
    lastError: string | null;
  }> {
    const deviceOnline = await this.adapter
      .getDeviceStatus()
      .then((s) => s.online)
      .catch(() => false);

    return {
      isRunning: this.isRunning,
      deviceOnline,
      lastSyncAt: this.lastSyncAt,
      lastHeartbeatAt: this.lastHeartbeatAt,
      outboxStats: this.outbox.getStats(),
      lastError: this.lastError,
    };
  }
}
