/**
 * Centralized Dashboard Query Result & Error Handling
 * 
 * Enforces typed results, prevents error-to-zero masking,
 * and supports partial failure tracking across dashboard widgets.
 */

export class DashboardQueryError extends Error {
  code?: string;
  details?: string;
  widgetKey?: string;

  constructor(message: string, code?: string, details?: string, widgetKey?: string) {
    super(message);
    this.name = 'DashboardQueryError';
    this.code = code;
    this.details = details;
    this.widgetKey = widgetKey;
  }
}

export type QueryStatus = 'idle' | 'loading' | 'success' | 'partial' | 'error' | 'empty';

export interface DashboardEnvelope<T> {
  data: T;
  isRealData: boolean;
  lastUpdated: string;
  hasPartialError: boolean;
  partialErrors: Record<string, string>;
}

export function createSuccessEnvelope<T>(
  data: T,
  isRealData = true,
  partialErrors: Record<string, string> = {}
): DashboardEnvelope<T> {
  return {
    data,
    isRealData,
    lastUpdated: new Date().toISOString(),
    hasPartialError: Object.keys(partialErrors).length > 0,
    partialErrors,
  };
}

/**
 * Safely executes a Supabase query and extracts data.
 * Throws a typed DashboardQueryError if the query returned a Postgrest error.
 */
export async function executeDbQuery<T>(
  queryPromise: PromiseLike<{ data: T | null; error: { message: string; code?: string; details?: string } | null }>,
  contextName: string
): Promise<T> {
  const result = await queryPromise;
  if (result.error) {
    throw new DashboardQueryError(
      `[${contextName}] ${result.error.message}`,
      result.error.code,
      result.error.details,
      contextName
    );
  }
  if (result.data === null || result.data === undefined) {
    return [] as unknown as T;
  }
  return result.data;
}

/**
 * Safely executes a count query.
 */
export async function executeCountQuery(
  queryPromise: PromiseLike<{ count: number | null; error: { message: string; code?: string; details?: string } | null }>,
  contextName: string
): Promise<number> {
  const result = await queryPromise;
  if (result.error) {
    throw new DashboardQueryError(
      `[${contextName}] ${result.error.message}`,
      result.error.code,
      result.error.details,
      contextName
    );
  }
  return result.count ?? 0;
}

/**
 * Coalesces simultaneous in-flight dashboard metric requests for the same scope key
 * (e.g. React StrictMode double mounts) without serving stale cached results later.
 */
export function coalesceDashboardRequest<T>(
  inFlightMap: Map<string, Promise<DashboardEnvelope<T>>>,
  key: string,
  factory: () => Promise<DashboardEnvelope<T>>
): Promise<DashboardEnvelope<T>> {
  const existing = inFlightMap.get(key);
  if (existing) {
    return existing;
  }

  const promise = factory().finally(() => {
    if (inFlightMap.get(key) === promise) {
      inFlightMap.delete(key);
    }
  });

  inFlightMap.set(key, promise);
  return promise;
}
