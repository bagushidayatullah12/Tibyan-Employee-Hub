import { create } from 'zustand';
import type { ThemeMode, Locale, AppViewMode } from '../types/common';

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
  setTheme: (theme: ThemeMode) => void;
  setLocale: (locale: Locale) => void;
  setActiveViewMode: (mode: AppViewMode) => void;
  toggleSidebar: () => void;
  setSidebarOpen: (isOpen: boolean) => void;
  toggleMobileMenu: () => void;
  setMobileMenuOpen: (isOpen: boolean) => void;
}

const getInitialTheme = (): ThemeMode => {
  const saved = localStorage.getItem('tibyan_theme') as ThemeMode | null;
  if (saved && ['light', 'dark', 'system'].includes(saved)) {
    return saved;
  }
  return 'system';
};

const getInitialLocale = (): Locale => {
  const saved = localStorage.getItem('tibyan_locale') as Locale | null;
  if (saved && ['id', 'ar'].includes(saved)) {
    return saved;
  }
  return 'id';
};

export const useUIStore = create<UIState>((set) => ({
  theme: getInitialTheme(),
  locale: getInitialLocale(),
  activeViewMode: 'admin',
  isSidebarOpen: true,
  isMobileMenuOpen: false,

  setTheme: (theme) => {
    localStorage.setItem('tibyan_theme', theme);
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
}));
