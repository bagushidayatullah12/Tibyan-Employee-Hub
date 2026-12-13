export type OfflineMutationKind =
  | 'leave.create'
  | 'permission.create'
  | 'announcement.confirm_read';

export type OfflineMutationStatus = 'pending' | 'syncing' | 'failed';

export interface OfflineMutationItem<TPayload = Record<string, unknown>> {
  id: string;
  idempotencyKey: string;
  kind: OfflineMutationKind;
  summary: string;
  payload: TPayload;
  status: OfflineMutationStatus;
  attempts: number;
  maxAttempts: number;
  createdAt: string;
  nextRetryAt: number;
  lastError: string | null;
}

export interface EnqueueOfflineMutationInput<TPayload = Record<string, unknown>> {
  kind: OfflineMutationKind;
  idempotencyKey: string;
  summary: string;
  payload: TPayload;
  maxAttempts?: number;
}

export type OfflineMutationExecutor = (
  payload: Record<string, unknown>
) => Promise<void>;

const IDB_NAME = 'tibyan_offline_outbox_v1';
const IDB_VERSION = 1;
const IDB_STORE = 'mutations';
const FALLBACK_LS_KEY = 'tibyan_offline_outbox_fallback_v1';

class OfflineMutationQueueManager {
  private executors = new Map<OfflineMutationKind, OfflineMutationExecutor>();
  private listeners = new Set<(items: OfflineMutationItem[]) => void>();
  private cache: OfflineMutationItem[] = [];
  private initialized = false;
  private isFlushing = false;

  constructor() {
    this.hydrateSyncFallback();
  }

  private hydrateSyncFallback(): void {
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(FALLBACK_LS_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            this.cache = parsed as OfflineMutationItem[];
          }
        }
      }
    } catch {
      this.cache = [];
    }
  }

  private persistMirror(): void {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(FALLBACK_LS_KEY, JSON.stringify(this.cache));
      }
    } catch {
      // ignore storage quota limit
    }
  }

  private openIdb(): Promise<IDBDatabase | null> {
    if (typeof indexedDB === 'undefined') return Promise.resolve(null);
    return new Promise((resolve) => {
      try {
        const req = indexedDB.open(IDB_NAME, IDB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) {
            db.createObjectStore(IDB_STORE, { keyPath: 'id' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  private async ensureInitialized(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;
    const db = await this.openIdb();
    if (!db) return;

    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const store = tx.objectStore(IDB_STORE);
        const req = store.getAll();
        req.onsuccess = () => {
          const idbItems = Array.isArray(req.result)
            ? (req.result as OfflineMutationItem[])
            : [];
          if (idbItems.length > 0) {
            const byId = new Map<string, OfflineMutationItem>();
            for (const item of idbItems) byId.set(item.id, item);
            for (const cached of this.cache) {
              if (!byId.has(cached.id)) byId.set(cached.id, cached);
            }
            this.cache = Array.from(byId.values()).sort((a, b) =>
              a.createdAt.localeCompare(b.createdAt)
            );
            this.persistMirror();
          }
          db.close();
          resolve();
        };
        req.onerror = () => {
          db.close();
          resolve();
        };
      } catch {
        db.close();
        resolve();
      }
    });
  }

  private async saveToStores(items: OfflineMutationItem[]): Promise<void> {
    this.cache = [...items].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    this.persistMirror();
    this.notify();

    const db = await this.openIdb();
    if (!db) return;

    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        const store = tx.objectStore(IDB_STORE);
        store.clear();
        for (const item of this.cache) {
          store.put(item);
        }
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          resolve();
        };
      } catch {
        db.close();
        resolve();
      }
    });
  }

  private notify(): void {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      try {
        listener(snap);
      } catch {
        // isolate subscriber errors
      }
    }
  }

  public registerExecutor(
    kind: OfflineMutationKind,
    executor: OfflineMutationExecutor
  ): void {
    this.executors.set(kind, executor);
  }

  public subscribe(listener: (items: OfflineMutationItem[]) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getSnapshot(): OfflineMutationItem[] {
    return this.cache.map((item) => ({ ...item }));
  }

  public async list(): Promise<OfflineMutationItem[]> {
    await this.ensureInitialized();
    return this.getSnapshot();
  }

  public async enqueue<TPayload extends Record<string, unknown>>(
    input: EnqueueOfflineMutationInput<TPayload>
  ): Promise<OfflineMutationItem<TPayload>> {
    await this.ensureInitialized();

    // Deduplicate idempotently while same logical mutation is active in queue
    const existing = this.cache.find(
      (item) => item.idempotencyKey === input.idempotencyKey && item.kind === input.kind
    );
    if (existing) {
      return existing as OfflineMutationItem<TPayload>;
    }

    const item: OfflineMutationItem<TPayload> = {
      id: `outbox-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      idempotencyKey: input.idempotencyKey,
      kind: input.kind,
      summary: input.summary,
      payload: input.payload,
      status: 'pending',
      attempts: 0,
      maxAttempts: input.maxAttempts ?? 5,
      createdAt: new Date().toISOString(),
      nextRetryAt: Date.now(),
      lastError: null,
    };

    await this.saveToStores([...this.cache, item]);
    return item;
  }

  public async discard(id: string): Promise<void> {
    await this.ensureInitialized();
    const filtered = this.cache.filter((item) => item.id !== id);
    await this.saveToStores(filtered);
  }

  public async retryItem(id: string): Promise<boolean> {
    await this.ensureInitialized();
    const target = this.cache.find((item) => item.id === id);
    if (!target) return false;
    const executor = this.executors.get(target.kind);
    if (!executor) return false;

    const updated = this.cache.map((item) =>
      item.id === id ? { ...item, status: 'syncing' as const, nextRetryAt: 0 } : item
    );
    await this.saveToStores(updated);

    try {
      await executor(target.payload);
      await this.discard(id);
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sinkronisasi gagal.';
      const nextAttempts = target.attempts + 1;
      const delay = Math.min(300_000, 3000 * 2 ** Math.min(nextAttempts, 6));
      const failedList = this.cache.map((item) =>
        item.id === id
          ? {
              ...item,
              attempts: nextAttempts,
              status:
                nextAttempts >= item.maxAttempts
                  ? ('failed' as const)
                  : ('pending' as const),
              nextRetryAt: Date.now() + delay,
              lastError: msg,
            }
          : item
      );
      await this.saveToStores(failedList);
      return false;
    }
  }

  public async flushAll(options?: {
    force?: boolean;
  }): Promise<{ processed: number; succeeded: number; failed: number }> {
    await this.ensureInitialized();
    if (this.isFlushing) {
      return { processed: 0, succeeded: 0, failed: 0 };
    }

    if (
      !options?.force &&
      typeof navigator !== 'undefined' &&
      navigator.onLine === false
    ) {
      return { processed: 0, succeeded: 0, failed: 0 };
    }

    this.isFlushing = true;
    let processed = 0;
    let succeeded = 0;
    let failed = 0;

    try {
      const now = Date.now();
      const snapshot = [...this.cache];

      for (const item of snapshot) {
        if (!options?.force && item.status === 'failed') continue;
        if (!options?.force && item.nextRetryAt > now) continue;

        const executor = this.executors.get(item.kind);
        if (!executor) continue;

        processed += 1;
        const ok = await this.retryItem(item.id);
        if (ok) succeeded += 1;
        else failed += 1;
      }
    } finally {
      this.isFlushing = false;
    }

    return { processed, succeeded, failed };
  }

  public async clearAllForTest(): Promise<void> {
    this.initialized = true;
    await this.saveToStores([]);
  }
}

export const offlineMutationQueue = new OfflineMutationQueueManager();
