// src/test/fingerprintGatewayAndAdapter.test.ts
// Unit & Integration tests for Solution P208 Adapter, Local Outbox, and Gateway Service

import { describe, it, expect, beforeEach } from 'vitest';
import { MockSolutionP208Adapter } from '../modules/fingerprint/adapter/MockSolutionP208Adapter';
import {
  RealSolutionP208Adapter,
  VendorProtocolNotAvailableError,
} from '../modules/fingerprint/adapter/RealSolutionP208Adapter';
import { LocalOutbox } from '../modules/fingerprint/gateway/LocalOutbox';
import { GatewayService } from '../modules/fingerprint/gateway/GatewayService';
import { GatewayHeartbeatPayload, GatewayIngestPayload, IngestResult } from '../types/fingerprint';

describe('Solution P208 Adapter & Local Gateway Architecture', () => {
  describe('MockSolutionP208Adapter', () => {
    let mockAdapter: MockSolutionP208Adapter;

    beforeEach(() => {
      mockAdapter = new MockSolutionP208Adapter();
    });

    it('connects and disconnects cleanly with simulated LAN configuration', async () => {
      expect(mockAdapter.isConnected()).toBe(false);

      const connected = await mockAdapter.connect({ ip: '192.168.10.208', port: 4370 });
      expect(connected).toBe(true);
      expect(mockAdapter.isConnected()).toBe(true);

      const status = await mockAdapter.getDeviceStatus();
      expect(status.online).toBe(true);
      expect(status.firmwareVersion).toBe('P208-FW-v2.1.04');
      expect(status.userCount).toBe(140);
      expect(status.lastPingMs).toBeGreaterThanOrEqual(0);

      await mockAdapter.disconnect();
      expect(mockAdapter.isConnected()).toBe(false);
    });

    it('fetches logs incrementally with cursor progression', async () => {
      await mockAdapter.connect({ ip: '192.168.10.208' });

      // Inject simulated punches into mock memory
      mockAdapter.simulateBulkLogs([
        {
          transactionId: 'tx-001',
          deviceUserId: '017',
          occurredAt: '2026-10-22T06:55:00+07:00',
          verificationMode: 'fingerprint',
        },
        {
          transactionId: 'tx-002',
          deviceUserId: '018',
          occurredAt: '2026-10-22T06:58:30+07:00',
          verificationMode: 'fingerprint',
        },
        {
          transactionId: 'tx-003',
          deviceUserId: '019',
          occurredAt: '2026-10-22T07:05:12+07:00',
          verificationMode: 'fingerprint',
        },
      ]);

      // First fetch without cursor with limit 2
      const batch1 = await mockAdapter.fetchNewLogs(null, 2);
      expect(batch1.logs.length).toBe(2);
      expect(batch1.logs[0].transactionId).toBe('tx-001');
      expect(batch1.logs[1].transactionId).toBe('tx-002');
      expect(batch1.nextCursor).toBe('tx-002');
      expect(batch1.hasMore).toBe(true);

      // Second fetch using cursor
      const batch2 = await mockAdapter.fetchNewLogs(batch1.nextCursor, 2);
      expect(batch2.logs.length).toBe(1);
      expect(batch2.logs[0].transactionId).toBe('tx-003');
      expect(batch2.nextCursor).toBe('tx-003');
      expect(batch2.hasMore).toBe(false);
    });

    it('handles simulated offline state and network failures gracefully', async () => {
      mockAdapter.setForceOffline(true);

      await expect(mockAdapter.connect({ ip: '192.168.10.208' })).rejects.toThrow(
        /LAN unreachable/
      );

      const status = await mockAdapter.getDeviceStatus();
      expect(status.online).toBe(false);
    });
  });

  describe('RealSolutionP208Adapter (Blocked Safety Constraint)', () => {
    it('throws VendorProtocolNotAvailableError to prevent protocol guessing', async () => {
      const realAdapter = new RealSolutionP208Adapter();
      expect(realAdapter.isBlocked).toBe(true);
      expect(realAdapter.vendor).toBe('Solution');
      expect(realAdapter.model).toBe('P208');

      await expect(realAdapter.connect({ ip: '192.168.10.208' })).rejects.toThrow(
        VendorProtocolNotAvailableError
      );
      await expect(realAdapter.getDeviceStatus()).rejects.toThrow(VendorProtocolNotAvailableError);
      await expect(realAdapter.fetchNewLogs(null)).rejects.toThrow(VendorProtocolNotAvailableError);
    });
  });

  describe('LocalOutbox (Queue, Idempotency, Retry Backoff, DLQ, Restart Persistence)', () => {
    let outbox: LocalOutbox;

    beforeEach(() => {
      outbox = new LocalOutbox('p208-ikhwan-01', {
        maxAttempts: 3,
        initialBackoffMs: 100,
        maxBackoffMs: 1000,
        batchSize: 10,
      });
    });

    it('enqueues logs and enforces deduplication', () => {
      const log1 = {
        transactionId: 'tx-101',
        deviceUserId: '017',
        occurredAt: '2026-10-22T06:50:00+07:00',
      };

      const enqueued1 = outbox.enqueue(log1);
      expect(enqueued1).toBe(true);
      expect(outbox.getCursor()).toBe('tx-101');

      // Duplicate enqueue of same transaction ID should be rejected
      const enqueuedDuplicate = outbox.enqueue(log1);
      expect(enqueuedDuplicate).toBe(false);

      const stats = outbox.getStats();
      expect(stats.total).toBe(1);
      expect(stats.pending).toBe(1);
    });

    it('dispatches pending batch and acknowledges successful sync', () => {
      outbox.enqueueBatch([
        { transactionId: 'tx-201', deviceUserId: '017', occurredAt: '2026-10-22T07:00:00+07:00' },
        { transactionId: 'tx-202', deviceUserId: '018', occurredAt: '2026-10-22T07:01:00+07:00' },
      ]);

      const pending = outbox.getPendingBatch();
      expect(pending.length).toBe(2);
      expect(outbox.getStats().inFlight).toBe(2);

      // Acknowledge delivery
      outbox.acknowledgeBatch(['tx-201', 'tx-202']);
      const stats = outbox.getStats();
      expect(stats.sent).toBe(2);
      expect(stats.pending).toBe(0);
      expect(stats.inFlight).toBe(0);
    });

    it('implements exponential backoff on failure and routes to dead-letter queue after max attempts', () => {
      outbox.enqueue({
        transactionId: 'tx-fail-01',
        deviceUserId: '017',
        occurredAt: '2026-10-22T07:00:00+07:00',
      });

      // Attempt 1 fails
      outbox.getPendingBatch();
      outbox.markBatchFailure(['tx-fail-01'], 'Connection timeout');
      let stats = outbox.getStats();
      expect(stats.deadLetter).toBe(0);

      // Attempt 2 fails
      const item = outbox.getAllItems()[0];
      item.nextRetryAt = Date.now() - 1; // Fast-forward retry timer
      outbox.getPendingBatch();
      outbox.markBatchFailure(['tx-fail-01'], '503 Service Unavailable');
      stats = outbox.getStats();
      expect(stats.deadLetter).toBe(0);

      // Attempt 3 fails (maxAttempts = 3 -> DLQ)
      item.nextRetryAt = Date.now() - 1;
      outbox.getPendingBatch();
      outbox.markBatchFailure(['tx-fail-01'], 'Failed 3 times');
      stats = outbox.getStats();
      expect(stats.deadLetter).toBe(1);
      expect(stats.pending).toBe(0);

      const dlq = outbox.getDeadLetters();
      expect(dlq.length).toBe(1);
      expect(dlq[0].lastError).toBe('Failed 3 times');

      // Requeue DLQ item
      const requeued = outbox.requeueDeadLetter('tx-fail-01');
      expect(requeued).toBe(true);
      expect(outbox.getStats().pending).toBe(1);
      expect(outbox.getStats().deadLetter).toBe(0);
    });

    it('survives gateway restarts by serializing and deserializing state', () => {
      outbox.enqueueBatch([
        { transactionId: 'tx-p1', deviceUserId: '017', occurredAt: '2026-10-22T07:00:00+07:00' },
        { transactionId: 'tx-p2', deviceUserId: '018', occurredAt: '2026-10-22T07:01:00+07:00' },
      ]);
      outbox.acknowledgeBatch(['tx-p1']); // tx-p1 is sent, tx-p2 is pending

      const savedState = outbox.serialize();
      expect(savedState.cursor).toBe('tx-p2');
      expect(savedState.items.length).toBe(2);

      // Simulate Gateway Crash & Reboot with fresh memory
      const restoredOutbox = LocalOutbox.deserialize(savedState);
      expect(restoredOutbox.getDeviceId()).toBe('p208-ikhwan-01');
      expect(restoredOutbox.getCursor()).toBe('tx-p2');

      const restoredStats = restoredOutbox.getStats();
      expect(restoredStats.sent).toBe(1);
      expect(restoredStats.pending).toBe(1);
    });
  });

  describe('GatewayService (Orchestrator, Polling, Heartbeat & Offline Recovery)', () => {
    let mockAdapter: MockSolutionP208Adapter;
    let gateway: GatewayService;
    let sentIngestPayloads: GatewayIngestPayload[];
    let sentHeartbeats: GatewayHeartbeatPayload[];
    let serverOnline: boolean;

    beforeEach(() => {
      mockAdapter = new MockSolutionP208Adapter();
      sentIngestPayloads = [];
      sentHeartbeats = [];
      serverOnline = true;

      gateway = new GatewayService(
        {
          deviceId: 'a0000000-0000-0000-0000-000000000001',
          localIdentifier: 'p208-ikhwan-01',
          institutionId: '11111111-1111-1111-1111-111111111111',
          branch: 'ikhwan',
          deviceIp: '192.168.10.208',
          pollIntervalMs: 100000,
          heartbeatIntervalMs: 100000,
        },
        mockAdapter
      );

      // Mock Ingest Dispatcher
      gateway.setIngestDispatcher(async (payload: GatewayIngestPayload): Promise<IngestResult> => {
        if (!serverOnline) {
          throw new Error('500 Internal Server Error: Gateway offline or backend down');
        }
        sentIngestPayloads.push(payload);
        return {
          success: true,
          batch_id: payload.idempotency_key,
          processed_count: payload.events.length,
          quarantined_count: 0,
          duplicate_count: 0,
          errors: [],
          cursor: payload.cursor,
        };
      });

      // Mock Heartbeat Dispatcher
      gateway.setHeartbeatDispatcher(async (payload: GatewayHeartbeatPayload) => {
        sentHeartbeats.push(payload);
        return { success: true };
      });
    });

    it('polls new terminal logs, advances outbox, and syncs to server', async () => {
      await gateway.start();

      // Add punches to mock terminal
      mockAdapter.simulateBulkLogs([
        {
          transactionId: 'tx-sync-1',
          deviceUserId: '017',
          occurredAt: '2026-10-22T06:50:00+07:00',
          verificationMode: 'fingerprint',
        },
        {
          transactionId: 'tx-sync-2',
          deviceUserId: '018',
          occurredAt: '2026-10-22T06:52:00+07:00',
          verificationMode: 'fingerprint',
        },
      ]);

      const result = await gateway.pollAndSync();
      expect(result.polled).toBe(2);
      expect(result.synced).toBe(2);

      expect(sentIngestPayloads.length).toBe(1);
      expect(sentIngestPayloads[0].events.length).toBe(2);
      expect(sentIngestPayloads[0].device_id).toBe('a0000000-0000-0000-0000-000000000001');

      const health = await gateway.getHealth();
      expect(health.deviceOnline).toBe(true);
      expect(health.outboxStats.pending).toBe(0);
      expect(health.outboxStats.sent).toBe(2);

      await gateway.stop();
    });

    it('accumulates logs in outbox when server is down and drains once reconnected', async () => {
      await gateway.start();
      serverOnline = false; // Simulate internet connection outage

      mockAdapter.simulateLog({
        transactionId: 'tx-offline-1',
        deviceUserId: '017',
        occurredAt: '2026-10-22T06:50:00+07:00',
        verificationMode: 'fingerprint',
      });

      // Polls terminal successfully, but server sync fails
      const offlineResult = await gateway.pollAndSync();
      expect(offlineResult.polled).toBe(1);
      expect(offlineResult.synced).toBe(0);

      // Event is safely kept in outbox
      expect(gateway.getOutbox().getStats().total).toBe(1);

      // Internet returns!
      serverOnline = true;
      const item = gateway.getOutbox().getAllItems()[0];
      item.nextRetryAt = Date.now() - 1; // Fast-forward retry timer

      const reconnectSynced = await gateway.syncOutboxOnce();
      expect(reconnectSynced).toBe(1);
      expect(gateway.getOutbox().getStats().sent).toBe(1);
      expect(gateway.getOutbox().getStats().pending).toBe(0);

      await gateway.stop();
    });

    it('dispatches heartbeat with terminal info and queue counters', async () => {
      await gateway.start();

      const hbSuccess = await gateway.sendHeartbeatOnce();
      expect(hbSuccess).toBe(true);
      expect(sentHeartbeats.length).toBeGreaterThan(0);

      const latestHb = sentHeartbeats[sentHeartbeats.length - 1];
      expect(latestHb.device_id).toBe('a0000000-0000-0000-0000-000000000001');
      expect(latestHb.firmware_version).toBe('P208-FW-v2.1.04');
      expect(latestHb.pending_outbox_count).toBe(0);

      await gateway.stop();
    });
  });
});
