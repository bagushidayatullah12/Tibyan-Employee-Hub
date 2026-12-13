// [Prinsip: 09. Pain Point] - Auto-save lokal terdebounce agar isian formulir tidak pernah hilang saat refresh atau gangguan jaringan.
// [Prinsip: 07. User Flow] - Sinkronisasi riwayat langkah ke URL parameter / session state agar navigasi maju-mundur aman.

import { useState, useEffect, useCallback, useRef } from 'react';

interface StoredDraftWrapper<T> {
  data: T;
  step?: string | number;
  updatedAt: string;
}

export interface UseFormAutoSaveOptions<T> {
  storageKey: string;
  data: T;
  step?: string | number;
  enabled?: boolean;
  isDirty?: boolean;
  debounceMs?: number;
  urlStepParam?: string;
}

export interface UseFormAutoSaveResult<T> {
  hasSavedDraft: boolean;
  savedDraftUpdatedAt: string | null;
  savedDraftData: T | null;
  savedDraftStep: string | number | undefined;
  lastAutoSavedAt: string | null;
  restoreDraft: () => StoredDraftWrapper<T> | null;
  dismissDraftPrompt: () => void;
  clearDraft: () => void;
}

function readStoredDraft<T>(storageKey: string): StoredDraftWrapper<T> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredDraftWrapper<T>;
    if (!parsed || typeof parsed !== 'object' || !('data' in parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function syncStepQueryParam(paramName: string, stepValue: string | number | null): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    if (stepValue === null || stepValue === '') {
      url.searchParams.delete(paramName);
    } else {
      url.searchParams.set(paramName, String(stepValue));
    }
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  } catch {
    // Abaikan di lingkungan tanpa history API penuh
  }
}

export function useFormAutoSave<T>({
  storageKey,
  data,
  step,
  enabled = true,
  isDirty = true,
  debounceMs = 350,
  urlStepParam,
}: UseFormAutoSaveOptions<T>): UseFormAutoSaveResult<T> {
  const [existingDraft, setExistingDraft] = useState<StoredDraftWrapper<T> | null>(() =>
    readStoredDraft<T>(storageKey)
  );
  const [promptDismissed, setPromptDismissed] = useState(false);
  const [lastAutoSavedAt, setLastAutoSavedAt] = useState<string | null>(null);
  const isFirstMountRef = useRef(true);

  useEffect(() => {
    setExistingDraft(readStoredDraft<T>(storageKey));
    setPromptDismissed(false);
  }, [storageKey]);

  // Sinkronkan langkah alur ke URL query parameter agar dapat ditelusuri ulang tanpa kehilangan konteks
  useEffect(() => {
    if (!enabled || !urlStepParam || step === undefined) return;
    syncStepQueryParam(urlStepParam, step);
    return () => {
      if (!enabled && urlStepParam) {
        syncStepQueryParam(urlStepParam, null);
      }
    };
  }, [enabled, urlStepParam, step]);

  // Auto-save terdebounce ke localStorage saat pengguna mengetik
  useEffect(() => {
    if (!enabled || !isDirty) return;
    if (isFirstMountRef.current) {
      isFirstMountRef.current = false;
      return;
    }

    const timer = setTimeout(() => {
      if (typeof window === 'undefined') return;
      try {
        const payload: StoredDraftWrapper<T> = {
          data,
          step,
          updatedAt: new Date().toISOString(),
        };
        window.localStorage.setItem(storageKey, JSON.stringify(payload));
        setLastAutoSavedAt(payload.updatedAt);
      } catch {
        // Abaikan jika penyimpanan penuh
      }
    }, debounceMs);

    return () => clearTimeout(timer);
  }, [enabled, isDirty, data, step, storageKey, debounceMs]);

  const restoreDraft = useCallback((): StoredDraftWrapper<T> | null => {
    const latest = existingDraft ?? readStoredDraft<T>(storageKey);
    setPromptDismissed(true);
    return latest;
  }, [existingDraft, storageKey]);

  const dismissDraftPrompt = useCallback(() => {
    setPromptDismissed(true);
  }, []);

  const clearDraft = useCallback(() => {
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem(storageKey);
      } catch {
        // Ignore
      }
    }
    setExistingDraft(null);
    setPromptDismissed(true);
    setLastAutoSavedAt(null);
    if (urlStepParam) {
      syncStepQueryParam(urlStepParam, null);
    }
  }, [storageKey, urlStepParam]);

  return {
    hasSavedDraft: Boolean(existingDraft) && !promptDismissed,
    savedDraftUpdatedAt: existingDraft?.updatedAt ?? null,
    savedDraftData: existingDraft?.data ?? null,
    savedDraftStep: existingDraft?.step,
    lastAutoSavedAt,
    restoreDraft,
    dismissDraftPrompt,
    clearDraft,
  };
}
