// src/test/offlineResilienceAndConsoleNoise.test.ts
// Unit and integration tests for Offline Resilience and Console Error Noise Suppression

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { authService } from '../modules/auth/authService';
import { cloudSyncService } from '../services/cloudSyncService';
import { userManagementService } from '../services/userManagementService';
import { notificationService } from '../services/notificationService';
import { announcementService } from '../services/announcementService';
import { supabase } from '../lib/supabase';
import * as supabaseModule from '../lib/supabase';
import { useAuthStore } from '../stores/useAuthStore';

describe('Offline Resilience & Console Error Noise Suppression', () => {
  let originalOnLine: boolean;

  beforeEach(() => {
    originalOnLine = navigator.onLine;
    vi.clearAllMocks();
  });

  afterEach(() => {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: originalOnLine,
      writable: true,
    });
    vi.restoreAllMocks();
  });

  it('authService.getInstitutions returns fallback instantly without calling supabase when offline', async () => {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: false,
      writable: true,
    });

    const fromSpy = vi.spyOn(supabase, 'from');

    const institutions = await authService.getInstitutions();

    expect(institutions).toBeDefined();
    expect(institutions.length).toBeGreaterThan(0);
    expect(institutions[0].slug).toBe('tibyan-ikhwan');
    // Ensure supabase was NOT queried
    expect(fromSpy).not.toHaveBeenCalled();
  });

  it('cloudSyncService.getCloudConfig returns fallback or local cache without calling supabase when offline', async () => {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: false,
      writable: true,
    });

    const fromSpy = vi.spyOn(supabase, 'from');

    const result = await cloudSyncService.getCloudConfig('test_offline_key', { test: true });

    expect(result).toEqual({ test: true });
    expect(fromSpy).not.toHaveBeenCalled();
  });

  it('cloudSyncService.pullAllCloudConfigs aborts early without calling supabase when offline', async () => {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: false,
      writable: true,
    });

    const fromSpy = vi.spyOn(supabase, 'from');

    await cloudSyncService.pullAllCloudConfigs();

    expect(fromSpy).not.toHaveBeenCalled();
  });

  it('userManagementService.fetchRemoteSupabaseProfiles returns local user accounts without querying supabase when offline', async () => {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: false,
      writable: true,
    });

    const fromSpy = vi.spyOn(supabase, 'from');

    const accounts = await userManagementService.fetchRemoteSupabaseProfiles();

    expect(Array.isArray(accounts)).toBe(true);
    expect(fromSpy).not.toHaveBeenCalled();
  });

  it('announcementService.getAnnouncements uses local cache when offline', async () => {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: false,
      writable: true,
    });

    const fromSpy = vi.spyOn(supabase, 'from');

    const announcements = await announcementService.getAnnouncements();

    expect(Array.isArray(announcements)).toBe(true);
    // Should not call Supabase
    expect(fromSpy).not.toHaveBeenCalled();
  });

  it('notificationService.getNotifications uses local store when offline', async () => {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: false,
      writable: true,
    });

    const fromSpy = vi.spyOn(supabase, 'from');

    const notifs = await notificationService.getNotifications({
      userId: 'test-user',
      roleCodes: ['guru_asatidz'],
    });

    expect(Array.isArray(notifs)).toBe(true);
    expect(fromSpy).not.toHaveBeenCalled();
  });

  it('dispatches online and offline window events gracefully without throwing', () => {
    expect(() => {
      window.dispatchEvent(new Event('offline'));
      window.dispatchEvent(new Event('online'));
    }).not.toThrow();
  });

  it('cloudSyncService setCloudConfig handles fallback gracefully', async () => {
    const success = await cloudSyncService.setCloudConfig('test_key', { foo: 'bar' });
    expect(typeof success).toBe('boolean');
  });

  it('useAuthStore.initializeAuth skips querying authenticated-only institutions REST endpoint when unauthenticated on /login', async () => {
    sessionStorage.clear();
    useAuthStore.setState({
      profile: null,
      roles: [],
      assignedRoles: [],
      isAuthenticated: false,
      isDemoSession: false,
      isLoading: false,
    });

    vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(true);
    vi.spyOn(authService, 'getSession').mockResolvedValue(null);
    const getInstitutionsSpy = vi.spyOn(authService, 'getInstitutions');
    const fromSpy = vi.spyOn(supabase, 'from');

    await useAuthStore.getState().initializeAuth();

    expect(getInstitutionsSpy).not.toHaveBeenCalled();
    expect(fromSpy).not.toHaveBeenCalled();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(useAuthStore.getState().institutions.length).toBeGreaterThan(0);
  });
});
