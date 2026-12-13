// [Prinsip: 07. Performance] - Singleton Web Worker RPC client untuk offload perhitungan berat dengan fallback sinkron aman di JSDOM/test.

import type { PrayerCoordinates, QiblaMetadata } from './prayerTimes';
import {
  processComputationRequest,
  type ComputationWorkerRequest,
  type ComputationWorkerResponse,
  type FuzzySearchCandidateInput,
  type FuzzySearchScoredId,
} from '../workers/computationWorker';

export type { FuzzySearchCandidateInput, FuzzySearchScoredId };

interface PendingWorkerRequest<T> {
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
type ComputationRequestPayload = DistributiveOmit<ComputationWorkerRequest, 'id'>;

let workerInstance: Worker | null = null;
let workerFailed = false;
let nextRequestId = 1;
const pendingRequests = new Map<number, PendingWorkerRequest<ComputationWorkerResponse>>();

function isWorkerSupported(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof Worker === 'undefined') return false;
  return true;
}

function getOrCreateWorker(): Worker | null {
  if (workerFailed || !isWorkerSupported()) {
    return null;
  }
  if (workerInstance) {
    return workerInstance;
  }

  try {
    const worker = new Worker(new URL('../workers/computationWorker.ts', import.meta.url), {
      type: 'module',
    });

    worker.onmessage = (event: MessageEvent<ComputationWorkerResponse>) => {
      const payload = event.data;
      if (!payload || typeof payload.id !== 'number') return;
      const entry = pendingRequests.get(payload.id);
      if (!entry) return;
      pendingRequests.delete(payload.id);
      if (payload.type === 'ERROR') {
        entry.reject(new Error(payload.message));
      } else {
        entry.resolve(payload);
      }
    };

    worker.onerror = () => {
      workerFailed = true;
      workerInstance = null;
      for (const [id, entry] of pendingRequests.entries()) {
        pendingRequests.delete(id);
        entry.reject(new Error('Computation worker error'));
      }
    };

    workerInstance = worker;
    return workerInstance;
  } catch {
    workerFailed = true;
    return null;
  }
}

async function dispatchWorkerRequest(
  payload: ComputationRequestPayload
): Promise<ComputationWorkerResponse> {
  const id = nextRequestId++;
  const fullRequest = { ...payload, id } as ComputationWorkerRequest;
  const worker = getOrCreateWorker();

  if (!worker) {
    return processComputationRequest(fullRequest);
  }

  try {
    return await new Promise<ComputationWorkerResponse>((resolve, reject) => {
      pendingRequests.set(id, { resolve, reject });
      worker.postMessage(fullRequest);
    });
  } catch {
    return processComputationRequest(fullRequest);
  }
}

/**
 * Hitung metadata arah & jarak Kiblat secara non-blocking melalui Web Worker.
 */
export async function computeQiblaAsync(
  coords?: PrayerCoordinates,
  locationLabelId?: string,
  locationLabelAr?: string
): Promise<QiblaMetadata> {
  const res = await dispatchWorkerRequest({
    type: 'COMPUTE_QIBLA',
    coords,
    locationLabelId,
    locationLabelAr,
  });

  if (res.type === 'COMPUTE_QIBLA_RESULT') {
    return res.qibla;
  }

  const fallback = processComputationRequest({
    id: 0,
    type: 'COMPUTE_QIBLA',
    coords,
    locationLabelId,
    locationLabelAr,
  });
  if (fallback.type === 'COMPUTE_QIBLA_RESULT') {
    return fallback.qibla;
  }
  throw new Error('Failed to compute Qibla metadata');
}

/**
 * Jalankan batch fuzzy search Command Palette pada Web Worker agar input keyboard tetap 60fps.
 */
export async function fuzzySearchItemsAsync(
  query: string,
  items: FuzzySearchCandidateInput[]
): Promise<FuzzySearchScoredId[]> {
  const res = await dispatchWorkerRequest({
    type: 'FUZZY_SEARCH_ROUTES',
    query,
    items,
  });

  if (res.type === 'FUZZY_SEARCH_ROUTES_RESULT') {
    return res.matches;
  }

  const fallback = processComputationRequest({
    id: 0,
    type: 'FUZZY_SEARCH_ROUTES',
    query,
    items,
  });
  return fallback.type === 'FUZZY_SEARCH_ROUTES_RESULT' ? fallback.matches : [];
}

/**
 * Exposed purely for unit testing worker termination / singleton reset.
 */
export function resetComputeWorkerForTests(): void {
  if (workerInstance) {
    workerInstance.terminate();
  }
  workerInstance = null;
  workerFailed = false;
  pendingRequests.clear();
}
