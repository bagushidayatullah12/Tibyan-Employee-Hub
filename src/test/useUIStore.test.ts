import { describe, it, expect, beforeEach } from 'vitest';
import { useUIStore } from '../stores/useUIStore';

describe('useUIStore', () => {
  beforeEach(() => {
    localStorage.clear();
    useUIStore.setState({
      theme: 'light',
      locale: 'id',
      activeViewMode: 'admin',
      isSidebarOpen: true,
    });
  });

  it('mengubah tema dan menyimpan ke localStorage', () => {
    const { setTheme } = useUIStore.getState();
    setTheme('dark');
    expect(useUIStore.getState().theme).toBe('dark');
    expect(localStorage.getItem('tibyan_theme')).toBe('dark');
  });

  it('mengubah bahasa (locale) ke bahasa Arab dan menyimpan ke localStorage', () => {
    const { setLocale } = useUIStore.getState();
    setLocale('ar');
    expect(useUIStore.getState().locale).toBe('ar');
    expect(localStorage.getItem('tibyan_locale')).toBe('ar');
  });

  it('mengubah activeViewMode antara admin dan employee', () => {
    const { setActiveViewMode } = useUIStore.getState();
    setActiveViewMode('employee');
    expect(useUIStore.getState().activeViewMode).toBe('employee');

    setActiveViewMode('admin');
    expect(useUIStore.getState().activeViewMode).toBe('admin');
  });

  it('melakukan toggle pada sidebar', () => {
    const { toggleSidebar } = useUIStore.getState();
    expect(useUIStore.getState().isSidebarOpen).toBe(true);
    toggleSidebar();
    expect(useUIStore.getState().isSidebarOpen).toBe(false);
    toggleSidebar();
    expect(useUIStore.getState().isSidebarOpen).toBe(true);
  });

  it('melakukan toggle dan set pada menu drawer mobile', () => {
    const { toggleMobileMenu, setMobileMenuOpen } = useUIStore.getState();
    expect(useUIStore.getState().isMobileMenuOpen).toBe(false);
    toggleMobileMenu();
    expect(useUIStore.getState().isMobileMenuOpen).toBe(true);
    setMobileMenuOpen(false);
    expect(useUIStore.getState().isMobileMenuOpen).toBe(false);
  });
});
