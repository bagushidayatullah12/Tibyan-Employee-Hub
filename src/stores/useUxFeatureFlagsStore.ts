// [Prinsip: 27. Hypothesis] - Feature flag terisolasi untuk menguji hipotesis antarmuka dan skenario survei secara terkontrol.
// [Prinsip: 12. User Interview] - Kontrol aktivasi jarak jauh untuk komponen modal intersep wawancara pengguna.

import { create } from 'zustand';
import type { FeatureFlagVariant, UxFeatureFlagConfig, UxFeatureFlagKey } from '../types/ux';

const FEATURE_FLAGS_STORAGE_KEY = 'tibyan_ux_feature_flags';

const DEFAULT_FLAGS: Record<UxFeatureFlagKey, UxFeatureFlagConfig> = {
  interview_intercept_enabled: {
    key: 'interview_intercept_enabled',
    enabled: false,
    variant: 'control',
    hypothesis: 'H1: Undangan wawancara kontekstual pasca tugas selesai meningkatkan partisipasi riset tanpa mengganggu alur.',
    updatedAt: '2026-11-13T00:00:00.000Z',
  },
  wizard_compact_stepper: {
    key: 'wizard_compact_stepper',
    enabled: true,
    variant: 'variant_b',
    hypothesis: 'H2: Pemecahan formulir panjang ke langkah terstruktur dengan Journey Map mengurangi drop-off pengisian.',
    updatedAt: '2026-11-13T00:00:00.000Z',
  },
  command_palette_fuzzy_v2: {
    key: 'command_palette_fuzzy_v2',
    enabled: true,
    variant: 'variant_b',
    hypothesis: 'H3: Pintasan Cmd+K / Ctrl+K dengan fuzzy matching memangkas waktu pencarian modul lintas peran.',
    updatedAt: '2026-11-13T00:00:00.000Z',
  },
  csat_post_action_enabled: {
    key: 'csat_post_action_enabled',
    enabled: true,
    variant: 'control',
    hypothesis: 'H4: Survei mikro CSAT dengan cooldown 7 hari menangkap sentimen tanpa memicu fatigue.',
    updatedAt: '2026-11-13T00:00:00.000Z',
  },
};

function loadInitialFlags(): Record<UxFeatureFlagKey, UxFeatureFlagConfig> {
  if (typeof window === 'undefined') return DEFAULT_FLAGS;
  try {
    const raw = window.localStorage.getItem(FEATURE_FLAGS_STORAGE_KEY);
    if (!raw) return DEFAULT_FLAGS;
    const parsed = JSON.parse(raw) as Partial<Record<UxFeatureFlagKey, UxFeatureFlagConfig>>;
    return {
      ...DEFAULT_FLAGS,
      ...parsed,
    };
  } catch {
    return DEFAULT_FLAGS;
  }
}

function persistFlags(flags: Record<UxFeatureFlagKey, UxFeatureFlagConfig>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(FEATURE_FLAGS_STORAGE_KEY, JSON.stringify(flags));
  } catch {
    // Abaikan kegagalan kuota storage
  }
}

interface UxFeatureFlagsState {
  flags: Record<UxFeatureFlagKey, UxFeatureFlagConfig>;
  isEnabled: (key: UxFeatureFlagKey) => boolean;
  getVariant: (key: UxFeatureFlagKey) => FeatureFlagVariant;
  setFlagConfig: (
    key: UxFeatureFlagKey,
    patch: Partial<Pick<UxFeatureFlagConfig, 'enabled' | 'variant' | 'hypothesis'>>
  ) => void;
  applyRemoteConfig: (
    remote: Partial<Record<UxFeatureFlagKey, Partial<UxFeatureFlagConfig>>>
  ) => void;
  resetFlags: () => void;
}

export const useUxFeatureFlagsStore = create<UxFeatureFlagsState>((set, get) => ({
  flags: loadInitialFlags(),

  isEnabled: (key) => Boolean(get().flags[key]?.enabled),

  getVariant: (key) => get().flags[key]?.variant ?? 'control',

  setFlagConfig: (key, patch) => {
    set((state) => {
      const current = state.flags[key] ?? DEFAULT_FLAGS[key];
      const nextFlags: Record<UxFeatureFlagKey, UxFeatureFlagConfig> = {
        ...state.flags,
        [key]: {
          ...current,
          ...patch,
          updatedAt: new Date().toISOString(),
        },
      };
      persistFlags(nextFlags);
      return { flags: nextFlags };
    });
  },

  applyRemoteConfig: (remote) => {
    set((state) => {
      const nextFlags = { ...state.flags };
      (Object.keys(remote) as UxFeatureFlagKey[]).forEach((key) => {
        const entry = remote[key];
        if (!entry || !nextFlags[key]) return;
        nextFlags[key] = {
          ...nextFlags[key],
          ...entry,
          updatedAt: new Date().toISOString(),
        };
      });
      persistFlags(nextFlags);
      return { flags: nextFlags };
    });
  },

  resetFlags: () => {
    persistFlags(DEFAULT_FLAGS);
    set({ flags: DEFAULT_FLAGS });
  },
}));
