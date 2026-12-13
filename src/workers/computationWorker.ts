// [Prinsip: 07. Performance] - Web Worker dedicated untuk offload kalkulasi astronomi Kiblat kustom & batch fuzzy search Command Palette di luar main thread.

import {
  getTibyanQiblaInfo,
  type PrayerCoordinates,
  type QiblaMetadata,
} from '../utils/prayerTimes';
import { fuzzyMatchQuery } from '../utils/fuzzySearch';

export interface ComputeQiblaWorkerRequest {
  id: number;
  type: 'COMPUTE_QIBLA';
  coords?: PrayerCoordinates;
  locationLabelId?: string;
  locationLabelAr?: string;
}

export interface FuzzySearchCandidateInput {
  id: string;
  haystack: string;
  recommended?: boolean;
}

export interface FuzzySearchRoutesWorkerRequest {
  id: number;
  type: 'FUZZY_SEARCH_ROUTES';
  query: string;
  items: FuzzySearchCandidateInput[];
}

export type ComputationWorkerRequest =
  | ComputeQiblaWorkerRequest
  | FuzzySearchRoutesWorkerRequest;

export interface FuzzySearchScoredId {
  id: string;
  score: number;
}

export type ComputationWorkerResponse =
  | {
      id: number;
      type: 'COMPUTE_QIBLA_RESULT';
      qibla: QiblaMetadata;
    }
  | {
      id: number;
      type: 'FUZZY_SEARCH_ROUTES_RESULT';
      matches: FuzzySearchScoredId[];
    }
  | {
      id: number;
      type: 'ERROR';
      message: string;
    };

/**
 * Pure request handler shared between the Web Worker runtime and synchronous fallbacks/unit tests.
 */
export function processComputationRequest(
  req: ComputationWorkerRequest
): ComputationWorkerResponse {
  try {
    if (req.type === 'COMPUTE_QIBLA') {
      const qibla = getTibyanQiblaInfo(req.coords, req.locationLabelId, req.locationLabelAr);
      return {
        id: req.id,
        type: 'COMPUTE_QIBLA_RESULT',
        qibla,
      };
    }

    const trimmed = req.query.trim();
    if (!trimmed) {
      return {
        id: req.id,
        type: 'FUZZY_SEARCH_ROUTES_RESULT',
        matches: req.items.map((item) => ({
          id: item.id,
          score: item.recommended ? 10 : 1,
        })),
      };
    }

    const matches: FuzzySearchScoredId[] = [];
    for (const item of req.items) {
      const result = fuzzyMatchQuery(trimmed, item.haystack);
      if (result.matched && result.score > 0) {
        matches.push({ id: item.id, score: result.score });
      }
    }
    matches.sort((a, b) => b.score - a.score);

    return {
      id: req.id,
      type: 'FUZZY_SEARCH_ROUTES_RESULT',
      matches,
    };
  } catch (err) {
    return {
      id: req.id,
      type: 'ERROR',
      message: err instanceof Error ? err.message : 'Worker computation failed',
    };
  }
}

interface WorkerScopeLike {
  onmessage: ((event: MessageEvent<ComputationWorkerRequest>) => void) | null;
  postMessage: (message: ComputationWorkerResponse) => void;
}

// Attach only inside an actual Worker global scope (never inside JSDOM/Browser main window)
if (
  typeof window === 'undefined' &&
  typeof self !== 'undefined' &&
  typeof self.postMessage === 'function'
) {
  const workerScope = self as unknown as WorkerScopeLike;
  workerScope.onmessage = (event: MessageEvent<ComputationWorkerRequest>) => {
    if (!event?.data || typeof event.data.id !== 'number') return;
    const response = processComputationRequest(event.data);
    workerScope.postMessage(response);
  };
}
