// src/modules/fingerprint/gateway/LocalOutbox.ts
// Local outbox for Solution P208 gateway with cursor tracking, retry backoff, DLQ, and persistence

export interface OutboxItem {
  id: string;
  deviceId: string;
  transactionId: string;
  deviceUserId: string;
  occurredAtLocal: string;
  verification: 'fingerprint' | 'password' | 'card' | 'other';
  rawPayload: Record<string, unknown>;
  rawHash?: string;
  status: 'pending' | 'in_flight' | 'sent' | 'dead_letter';
  attemptCount: number;
  nextRetryAt: number;
  lastError?: string;
  createdAt: number;
  sentAt?: number;
}

export interface OutboxConfig {
  maxAttempts?: number;
  initialBackoffMs?: number;
  maxBackoffMs?: number;
  batchSize?: number;
}

export interface OutboxSerializedState {
  deviceId: string;
  cursor: string | null;
  items: OutboxItem[];
  savedAt: number;
}

export class LocalOutbox {
  private deviceId: string;
  private cursor: string | null = null;
  private items: Map<string, OutboxItem> = new Map(); // key: transactionId
  private config: Required<OutboxConfig>;

  constructor(deviceId: string, config: OutboxConfig = {}) {
    this.deviceId = deviceId;
    this.config = {
      maxAttempts: config.maxAttempts ?? 5,
      initialBackoffMs: config.initialBackoffMs ?? 1000,
      maxBackoffMs: config.maxBackoffMs ?? 60000,
      batchSize: config.batchSize ?? 50,
    };
  }

  getDeviceId(): string {
    return this.deviceId;
  }

  getCursor(): string | null {
    return this.cursor;
  }

  setCursor(cursor: string | null): void {
    this.cursor = cursor;
  }

  /**
   * Enqueue a new transaction log from the adapter into the outbox.
   * Enforces transaction-level idempotency: duplicate transactionId is ignored.
   */
  enqueue(
    log: {
      transactionId: string;
      deviceUserId: string;
      occurredAt: string;
      verificationMode?: 'fingerprint' | 'password' | 'card' | 'other';
      rawHash?: string;
      rawPayload?: Record<string, unknown>;
    }
  ): boolean {
    if (this.items.has(log.transactionId)) {
      return false; // Already present, skip
    }

    const item: OutboxItem = {
      id: `outbox-${this.deviceId}-${log.transactionId}`,
      deviceId: this.deviceId,
      transactionId: log.transactionId,
      deviceUserId: log.deviceUserId,
      occurredAtLocal: log.occurredAt,
      verification: log.verificationMode || 'fingerprint',
      rawPayload: log.rawPayload || { simulated: true, vendor: 'Solution', model: 'P208' },
      rawHash: log.rawHash,
      status: 'pending',
      attemptCount: 0,
      nextRetryAt: 0, // Immediately eligible
      createdAt: Date.now(),
    };

    this.items.set(log.transactionId, item);
    this.cursor = log.transactionId;
    return true;
  }

  /**
   * Enqueue a batch of logs, advancing the cursor to the last log's ID.
   */
  enqueueBatch(
    logs: Array<{
      transactionId: string;
      deviceUserId: string;
      occurredAt: string;
      verificationMode?: 'fingerprint' | 'password' | 'card' | 'other';
      rawHash?: string;
      rawPayload?: Record<string, unknown>;
    }>
  ): number {
    let enqueuedCount = 0;
    for (const log of logs) {
      if (this.enqueue(log)) {
        enqueuedCount++;
      }
    }
    return enqueuedCount;
  }

  /**
   * Get pending items eligible for sending right now.
   * Marks eligible items as 'in_flight'.
   */
  getPendingBatch(limit?: number): OutboxItem[] {
    const batchLimit = limit || this.config.batchSize;
    const now = Date.now();
    const result: OutboxItem[] = [];

    for (const item of this.items.values()) {
      if (result.length >= batchLimit) break;
      if (item.status === 'pending' && item.nextRetryAt <= now) {
        item.status = 'in_flight';
        result.push(item);
      }
    }

    return result;
  }

  /**
   * Acknowledge successful delivery to backend ingestion.
   */
  acknowledgeBatch(transactionIds: string[]): void {
    const now = Date.now();
    for (const txId of transactionIds) {
      const item = this.items.get(txId);
      if (item) {
        item.status = 'sent';
        item.sentAt = now;
      }
    }
  }

  /**
   * Mark batch as failed (e.g. offline network error, server 500).
   * Calculates exponential backoff or routes to dead-letter queue if max attempts exceeded.
   */
  markBatchFailure(transactionIds: string[], errorMessage: string): void {
    const now = Date.now();
    for (const txId of transactionIds) {
      const item = this.items.get(txId);
      if (!item) continue;

      item.attemptCount++;
      item.lastError = errorMessage;

      if (item.attemptCount >= this.config.maxAttempts) {
        item.status = 'dead_letter';
      } else {
        item.status = 'pending';
        // Exponential backoff: baseDelay * 2^(attempts - 1)
        const delay = Math.min(
          this.config.initialBackoffMs * Math.pow(2, item.attemptCount - 1),
          this.config.maxBackoffMs
        );
        item.nextRetryAt = now + delay;
      }
    }
  }

  /**
   * Re-queue an item from the dead-letter queue back to pending.
   */
  requeueDeadLetter(transactionId: string): boolean {
    const item = this.items.get(transactionId);
    if (!item || item.status !== 'dead_letter') return false;

    item.status = 'pending';
    item.attemptCount = 0;
    item.nextRetryAt = 0;
    item.lastError = undefined;
    return true;
  }

  /**
   * Inspect current outbox counters.
   */
  getStats(): {
    total: number;
    pending: number;
    inFlight: number;
    sent: number;
    deadLetter: number;
    cursor: string | null;
  } {
    let pending = 0;
    let inFlight = 0;
    let sent = 0;
    let deadLetter = 0;

    for (const item of this.items.values()) {
      if (item.status === 'pending') pending++;
      else if (item.status === 'in_flight') inFlight++;
      else if (item.status === 'sent') sent++;
      else if (item.status === 'dead_letter') deadLetter++;
    }

    return {
      total: this.items.size,
      pending,
      inFlight,
      sent,
      deadLetter,
      cursor: this.cursor,
    };
  }

  getDeadLetters(): OutboxItem[] {
    const result: OutboxItem[] = [];
    for (const item of this.items.values()) {
      if (item.status === 'dead_letter') {
        result.push(item);
      }
    }
    return result;
  }

  getAllItems(): OutboxItem[] {
    return Array.from(this.items.values());
  }

  /**
   * Serialization to persist outbox across process restarts.
   */
  serialize(): OutboxSerializedState {
    return {
      deviceId: this.deviceId,
      cursor: this.cursor,
      items: Array.from(this.items.values()),
      savedAt: Date.now(),
    };
  }

  /**
   * Hydrate outbox from serialized state (e.g. read from local SQLite or JSON file on gateway).
   */
  static deserialize(state: OutboxSerializedState, config?: OutboxConfig): LocalOutbox {
    const outbox = new LocalOutbox(state.deviceId, config);
    outbox.cursor = state.cursor;
    for (const item of state.items) {
      // If an item was in_flight when the process died, revert to pending
      const restoredItem = { ...item };
      if (restoredItem.status === 'in_flight') {
        restoredItem.status = 'pending';
      }
      outbox.items.set(restoredItem.transactionId, restoredItem);
    }
    return outbox;
  }

  clearSent(): void {
    for (const [txId, item] of this.items.entries()) {
      if (item.status === 'sent') {
        this.items.delete(txId);
      }
    }
  }

  reset(): void {
    this.cursor = null;
    this.items.clear();
  }
}
