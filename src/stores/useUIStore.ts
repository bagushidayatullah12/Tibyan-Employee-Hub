import { create } from 'zustand';
import type { ThemeMode, Locale, AppViewMode } from '../types/common';
import type { FontScale, InterfaceDensity, ReducedMotionPreference } from '../types/ux';

// [Prinsip: 05. User-Centered Design] - Sinkronisasi preferensi lokal pengguna (tema, bahasa, kontras, gerak, kepadatan UI, skala teks) ke localStorage.
// [Prinsip: 10. Persona] - Mendukung mode tampilan berbasis persona ('guided' untuk pemandu pegawai, 'compact' untuk admin ahli).
interface UIState {
  theme: ThemeMode;
  locale: Locale;
  /**
   * Presentation/Developer preview mode only.
   * WARNING: Never use activeViewMode for authorization or access control!
   * Authorization must always be derived from useAuthStore.roles and scopeResolver.
   */
  activeViewMode: AppViewMode;
  isSidebarOpen: boolean;
  isMobileMenuOpen: boolean;
  highContrast: boolean;
  reducedMotionPreference: ReducedMotionPreference;
  interfaceDensity: InterfaceDensity;
  fontScale: FontScale;
  biometricLockEnabled: boolean;
  setTheme: (theme: ThemeMode) => void;
  setLocale: (locale: Locale) => void;
  setActiveViewMode: (mode: AppViewMode) => void;
  toggleSidebar: () => void;
  setSidebarOpen: (isOpen: boolean) => void;
  toggleMobileMenu: () => void;
  setMobileMenuOpen: (isOpen: boolean) => void;
  setHighContrast: (enabled: boolean) => void;
  setReducedMotionPreference: (pref: ReducedMotionPreference) => void;
  setInterfaceDensity: (density: InterfaceDensity) => void;
  setFontScale: (scale: FontScale) => void;
  setBiometricLockEnabled: (enabled: boolean) => void;
}

const getInitialTheme = (): ThemeMode => {
  const saved = localStorage.getItem('tibyan_theme') as ThemeMode | null;
  if (saved && ['light', 'dark', 'system'].includes(saved)) {
    return saved;
  }
  return 'system';
};

/** Synchronously applies `.dark`/`.light` class and `color-scheme` to `<html>` to prevent white/theme flashes. */
export function syncThemeClassToDom(theme: ThemeMode): boolean {
  let prefersDark = false;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    try {
      prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    } catch {
      prefersDark = false;
    }
  }
  const isDark = theme === 'dark' || (theme !== 'light' && prefersDark);

  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.classList.toggle('dark', isDark);
    root.classList.toggle('light', !isDark);
    root.style.colorScheme = isDark ? 'dark' : 'light';
  }

  return isDark;
}

const initialTheme = getInitialTheme();
syncThemeClassToDom(initialTheme);

const getInitialLocale = (): Locale => {
  const saved = localStorage.getItem('tibyan_locale') as Locale | null;
  if (saved && ['id', 'ar'].includes(saved)) {
    return saved;
  }
  return 'id';
};

const getInitialHighContrast = (): boolean => {
  return localStorage.getItem('tibyan_high_contrast') === 'true';
};

const getInitialReducedMotion = (): ReducedMotionPreference => {
  const saved = localStorage.getItem('tibyan_reduced_motion') as ReducedMotionPreference | null;
  if (saved && ['system', 'reduce', 'no-preference'].includes(saved)) {
    return saved;
  }
  return 'system';
};

const getInitialDensity = (): InterfaceDensity => {
  const saved = localStorage.getItem('tibyan_interface_density') as InterfaceDensity | null;
  if (saved && ['guided', 'compact'].includes(saved)) {
    return saved;
  }
  return 'guided';
};

const getInitialFontScale = (): FontScale => {
  const saved = localStorage.getItem('tibyan_font_scale') as FontScale | null;
  if (saved && ['normal', 'large'].includes(saved)) {
    return saved;
  }
  return 'normal';
};

const getInitialBiometricLock = (): boolean => {
  return localStorage.getItem('tibyan_biometric_lock_enabled') === 'true';
};

export const useUIStore = create<UIState>((set) => ({
  theme: initialTheme,
  locale: getInitialLocale(),
  activeViewMode: 'admin',
  isSidebarOpen: true,
  isMobileMenuOpen: false,
  highContrast: getInitialHighContrast(),
  reducedMotionPreference: getInitialReducedMotion(),
  interfaceDensity: getInitialDensity(),
  fontScale: getInitialFontScale(),
  biometricLockEnabled: getInitialBiometricLock(),

  setTheme: (theme) => {
    localStorage.setItem('tibyan_theme', theme);
    syncThemeClassToDom(theme);
    set({ theme });
  },

  setLocale: (locale) => {
    localStorage.setItem('tibyan_locale', locale);
    set({ locale });
  },

  setActiveViewMode: (activeViewMode) => set({ activeViewMode }),

  toggleSidebar: () => set((state) => ({ isSidebarOpen: !state.isSidebarOpen })),

  setSidebarOpen: (isSidebarOpen) => set({ isSidebarOpen }),

  toggleMobileMenu: () => set((state) => ({ isMobileMenuOpen: !state.isMobileMenuOpen })),

  setMobileMenuOpen: (isMobileMenuOpen) => set({ isMobileMenuOpen }),

  setHighContrast: (highContrast) => {
    localStorage.setItem('tibyan_high_contrast', String(highContrast));
    set({ highContrast });
  },

  setReducedMotionPreference: (reducedMotionPreference) => {
    localStorage.setItem('tibyan_reduced_motion', reducedMotionPreference);
    set({ reducedMotionPreference });
  },

  setInterfaceDensity: (interfaceDensity) => {
    localStorage.setItem('tibyan_interface_density', interfaceDensity);
    set({ interfaceDensity });
  },

  setFontScale: (fontScale) => {
    localStorage.setItem('tibyan_font_scale', fontScale);
    set({ fontScale });
  },

  setBiometricLockEnabled: (biometricLockEnabled) => {
    localStorage.setItem('tibyan_biometric_lock_enabled', String(biometricLockEnabled));
    set({ biometricLockEnabled });
  },
}));
