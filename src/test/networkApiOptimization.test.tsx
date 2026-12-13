import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { NotificationBell } from '../components/layout/NotificationBell';
import { notificationService } from '../services/notificationService';
import { authService } from '../modules/auth/authService';
import { useAuthStore, DEFAULT_INSTITUTIONS } from '../stores/useAuthStore';
import { DEMO_USERS } from '../modules/auth/demoUsers';
import { supabase, STORAGE_CUSTOM_CONFIG_KEY, CANONICAL_SUPABASE_PROJECT_URL } from '../lib/supabase';

const rootDir = path.resolve(__dirname, '../..');

describe('Supabase Network API Optimization Guards', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    notificationService._resetMockStore();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('prevents double notification fetch on ownsBackgroundSync transition and stable role/institution updates', async () => {
    const getNotifsSpy = vi.spyOn(notificationService, 'getNotifications').mockResolvedValue([]);
    const adminFixture = DEMO_USERS.find((u) => u.roleCode === 'admin_hr')!;

    useAuthStore
      .getState()
      .setMockSession(adminFixture.profile, adminFixture.roles, DEFAULT_INSTITUTIONS[0]);

    render(
      <MemoryRouter>
        <NotificationBell variant="on-hero" />
      </MemoryRouter>
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    // Ownership flip false -> true on mount must NOT re-trigger loadNotifications
    expect(getNotifsSpy).toHaveBeenCalledTimes(1);
    expect(getNotifsSpy).toHaveBeenCalledWith(expect.any(Object), { limit: 50 });

    // Updating Zustand with cloned roles/institution references (identical IDs) must NOT re-fetch
    await act(async () => {
      useAuthStore.setState({
        roles: adminFixture.roles.map((r) => ({ ...r })),
        activeInstitution: { ...DEFAULT_INSTITUTIONS[0] },
      });
      await Promise.resolve();
    });

    expect(getNotifsSpy).toHaveBeenCalledTimes(1);
  });

  it('coalesces concurrent authService.getSession() and getInstitutions() calls', async () => {
    const fakeSession = { access_token: 'tok-1', user: { id: 'u-1', email: 'u1@tibyan.sch.id' } };
    let resolveSession!: (val: { data: { session: unknown }; error: null }) => void;
    const sessionGate = new Promise<{ data: { session: unknown }; error: null }>((res) => {
      resolveSession = res;
    });

    const authGetSessionSpy = vi
      .spyOn(supabase.auth, 'getSession')
      .mockImplementation(() => sessionGate as ReturnType<typeof supabase.auth.getSession>);

    const p1 = authService.getSession();
    const p2 = authService.getSession();

    expect(authGetSessionSpy).toHaveBeenCalledTimes(1);

    resolveSession({ data: { session: fakeSession }, error: null });
    const [s1, s2] = await Promise.all([p1, p2]);
    expect(s1).toEqual(fakeSession);
    expect(s2).toEqual(fakeSession);

    let resolveInstitutions!: (val: { data: unknown[]; error: null }) => void;
    const institutionsGate = new Promise<{ data: unknown[]; error: null }>((res) => {
      resolveInstitutions = res;
    });

    localStorage.setItem(
      STORAGE_CUSTOM_CONFIG_KEY,
      JSON.stringify({
        url: CANONICAL_SUPABASE_PROJECT_URL,
        anonKey: 'eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9.mockpayload.sig',
      })
    );

    const fromSpy = vi.spyOn(supabase, 'from').mockImplementation(
      () =>
        ({
          select: () => ({
            eq: () => ({
              order: () => institutionsGate,
            }),
          }),
        }) as unknown as ReturnType<typeof supabase.from>
    );

    const i1 = authService.getInstitutions();
    const i2 = authService.getInstitutions();
    expect(fromSpy).toHaveBeenCalledTimes(1);

    resolveInstitutions({ data: DEFAULT_INSTITUTIONS, error: null });
    const [instRes1, instRes2] = await Promise.all([i1, i2]);
    expect(instRes1).toHaveLength(DEFAULT_INSTITUTIONS.length);
    expect(instRes2).toHaveLength(DEFAULT_INSTITUTIONS.length);
    localStorage.removeItem(STORAGE_CUSTOM_CONFIG_KEY);
  });

  it('uses explicit column projection, unified cloud cache, SWR config session cache, and parallel fetch in notificationService', () => {
    const notifSrc = fs.readFileSync(
      path.join(rootDir, 'src/services/notificationService.ts'),
      'utf8'
    );
    const cloudSrc = fs.readFileSync(
      path.join(rootDir, 'src/services/cloudSyncService.ts'),
      'utf8'
    );
    const authStoreSrc = fs.readFileSync(
      path.join(rootDir, 'src/stores/useAuthStore.ts'),
      'utf8'
    );

    expect(notifSrc).toContain('NOTIFICATION_SELECT_COLUMNS');
    expect(notifSrc).not.toContain(".from('notifications')\n        .select('*')");
    expect(notifSrc).toContain('CLOUD_NOTIFICATIONS_FRESH_TTL_MS');
    expect(notifSrc).toContain('inFlightCloudNotificationsFetch');
    expect(notifSrc).toContain('Promise.allSettled([');

    expect(cloudSrc).toContain('tibyan_cloud_configs_pulled_at');
    expect(cloudSrc).toContain('Stale-while-revalidate');

    expect(authStoreSrc).toContain('inFlightSyncSessionPromise');
    expect(authStoreSrc).toContain('SESSION_SYNC_COOLDOWN_MS');
  });
});
