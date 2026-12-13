import { StrictMode, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { HeroHeader } from '@/components/layout/HeroHeader';
import { PrayerScheduleModal } from '@/components/layout/PrayerScheduleModal';
import { usePrayerLocationStore } from '@/stores/usePrayerLocationStore';
import { useUIStore } from '@/stores/useUIStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { DEMO_INSTITUTIONS, DEMO_USERS } from '@/modules/auth/demoUsers';
import {
  getActiveOverlayIds,
  handleNativeBackRequest,
  installOverlayBackListeners,
  resetOverlayBackStackForTests,
} from '@/utils/overlayBackStack';

function createNativeBridgeMock(overrides: Partial<NonNullable<Window['TibyanNativeAndroid']>> = {}) {
  return {
    showHeadsUp: vi.fn(),
    syncUserContext: vi.fn(),
    clearUserContext: vi.fn(),
    markNotificationSeen: vi.fn(),
    openNotificationSettings: vi.fn(),
    isNativeApk: () => true,
    hasNativeCompassSensor: () => true,
    startCompass: vi.fn(),
    stopCompass: vi.fn(),
    setHasOpenOverlay: vi.fn(),
    ...overrides,
  };
}

function HarnessWithModalAndRoute() {
  const [open, setOpen] = useState(true);
  return (
    <MemoryRouter>
      <div data-testid="host-app-shell">
        <button type="button" onClick={() => setOpen(true)}>
          Reopen Qibla
        </button>
        <PrayerScheduleModal
          isOpen={open}
          onClose={() => setOpen(false)}
          branchLabel="Ponpes At Tibyan Ikhwan"
        />
      </div>
    </MemoryRouter>
  );
}

describe('GPS / Qibla Compass Menu Exit & Back Navigation (APK, PWA, Keyboard, Safe Area)', () => {
  beforeEach(() => {
    cleanup();
    resetOverlayBackStackForTests();
    localStorage.clear();
    usePrayerLocationStore.getState().resetToTibyanDefault('IKHWAN');
    useUIStore.setState({ locale: 'id', theme: 'light', activeViewMode: 'employee' });

    const employee = DEMO_USERS.find((u) => u.roleCode === 'pegawai') || DEMO_USERS[0];
    useAuthStore.setState({
      profile: employee.profile,
      roles: employee.roles,
      assignedRoles: employee.roles,
      activeRoleCode: employee.roleCode,
      activeInstitution: DEMO_INSTITUTIONS[0],
      institutions: DEMO_INSTITUTIONS,
      shellKind: 'employee',
      primaryDashboard: 'employee',
      isAuthenticated: true,
      isDemoSession: false,
      isLoading: false,
    });

    delete window.TibyanNativeAndroid;
    installOverlayBackListeners();
  });

  afterEach(() => {
    cleanup();
    resetOverlayBackStackForTests();
    delete window.TibyanNativeAndroid;
    vi.restoreAllMocks();
  });

  it('registers __tibyanHandleNativeBack and closes nested PrayerLocationModal -> PrayerScheduleModal in strict LIFO order without exiting the app', async () => {
    const bridge = createNativeBridgeMock();
    window.TibyanNativeAndroid = bridge;

    render(
      <MemoryRouter>
        <HeroHeader
          portalKind="employee"
          roleTitleId="Portal Pegawai"
          branchLabel="Ponpes At Tibyan Ikhwan"
          displayName="Fulan"
        />
      </MemoryRouter>
    );

    // Root screen before opening modal reports 'root'
    expect(window.__tibyanHandleNativeBack?.()).toBe('root');
    expect(bridge.setHasOpenOverlay).not.toHaveBeenCalledWith(true);

    // 1. User opens GPS / Qibla modal from hero prayer widget
    fireEvent.click(screen.getByTestId('hero-prayer-widget'));
    expect(
      await screen.findByTestId('prayer-schedule-modal', {}, { timeout: 5000 })
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(bridge.setHasOpenOverlay).toHaveBeenLastCalledWith(true);
      expect(getActiveOverlayIds()).toHaveLength(1);
    });

    // 2. User opens child location adjustment modal ("Ponpes At Tibyan Ikhwan")
    fireEvent.click(screen.getByTestId('btn-open-prayer-location'));
    expect(
      await screen.findByText('Atur Lokasi Jadwal Sholat', {}, { timeout: 5000 })
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(getActiveOverlayIds()).toHaveLength(2);
    });

    // 3. First Android hardware/gesture Back closes ONLY PrayerLocationModal
    let outcome: string | undefined;
    act(() => {
      outcome = window.__tibyanHandleNativeBack?.();
    });
    expect(outcome).toBe('overlay');
    expect(screen.queryByText('Atur Lokasi Jadwal Sholat')).not.toBeInTheDocument();
    expect(screen.getByTestId('prayer-schedule-modal')).toBeInTheDocument();
    expect(bridge.setHasOpenOverlay).toHaveBeenLastCalledWith(true);

    // 4. Second Android hardware/gesture Back closes PrayerScheduleModal & stops native compass, keeping user inside HeroHeader
    act(() => {
      outcome = window.__tibyanHandleNativeBack?.();
    });
    expect(outcome).toBe('overlay');
    expect(screen.queryByTestId('prayer-schedule-modal')).not.toBeInTheDocument();
    expect(screen.getByTestId('hero-prayer-widget')).toBeInTheDocument();
    expect(bridge.stopCompass).toHaveBeenCalled();
    expect(bridge.setHasOpenOverlay).toHaveBeenLastCalledWith(false);

    // 5. Only after all overlays are closed does root Back report 'root'
    expect(window.__tibyanHandleNativeBack?.()).toBe('root');
  });

  it('intercepts browser / PWA popstate edge-swipe Back before React Router and keeps user in app', async () => {
    const pushStateSpy = vi.spyOn(window.history, 'pushState');
    const routerLatePopListener = vi.fn();
    window.addEventListener('popstate', routerLatePopListener);

    try {
      render(
        <StrictMode>
          <HarnessWithModalAndRoute />
        </StrictMode>
      );

      // Wait for microtask history guard sync
      await act(async () => {
        await Promise.resolve();
      });

      expect(screen.getByTestId('prayer-schedule-modal')).toBeInTheDocument();
      expect(screen.getByTestId('host-app-shell')).toBeInTheDocument();
      // Even under StrictMode double mount, pushState pushes only once for the single open modal
      expect(pushStateSpy).toHaveBeenCalledTimes(1);

      // Simulate browser/PWA Back swipe firing popstate
      act(() => {
        window.dispatchEvent(new PopStateEvent('popstate'));
      });

      // Modal closes, host shell remains rendered, and late popstate listener was stopped
      expect(screen.queryByTestId('prayer-schedule-modal')).not.toBeInTheDocument();
      expect(screen.getByTestId('host-app-shell')).toBeInTheDocument();
      expect(routerLatePopListener).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener('popstate', routerLatePopListener);
    }
  });

  it('closes only top-most modal on Escape key and supports backdrop click on PrayerLocationModal', async () => {
    render(<HarnessWithModalAndRoute />);

    expect(screen.getByTestId('prayer-schedule-modal')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('btn-open-prayer-location'));
    const locationHeading = await screen.findByText('Atur Lokasi Jadwal Sholat', {}, { timeout: 5000 });
    const locationDialog = locationHeading.closest('[role="dialog"]');
    expect(locationDialog).toBeInTheDocument();
    await waitFor(() => expect(getActiveOverlayIds()).toHaveLength(2));

    // Pressing Escape when both modals are open closes ONLY PrayerLocationModal
    act(() => {
      fireEvent.keyDown(window, { key: 'Escape' });
    });
    expect(screen.queryByText('Atur Lokasi Jadwal Sholat')).not.toBeInTheDocument();
    expect(screen.getByTestId('prayer-schedule-modal')).toBeInTheDocument();

    // Open location modal again and click its backdrop -> closes only location modal
    fireEvent.click(screen.getByTestId('btn-open-prayer-location'));
    const reopenedLocationHeading = await screen.findByText('Atur Lokasi Jadwal Sholat', {}, { timeout: 5000 });
    const reopenedLocationDialog = reopenedLocationHeading.closest('[role="dialog"]') as HTMLElement;
    await waitFor(() => expect(getActiveOverlayIds()).toHaveLength(2));
    fireEvent.click(reopenedLocationDialog);
    expect(screen.queryByText('Atur Lokasi Jadwal Sholat')).not.toBeInTheDocument();
    expect(screen.getByTestId('prayer-schedule-modal')).toBeInTheDocument();

    // Pressing Escape now closes PrayerScheduleModal cleanly
    act(() => {
      fireEvent.keyDown(window, { key: 'Escape' });
    });
    expect(screen.queryByTestId('prayer-schedule-modal')).not.toBeInTheDocument();
    expect(screen.getByTestId('host-app-shell')).toBeInTheDocument();
  });

  it('closes Qibla modal cleanly when tapping mobile top-left back button and clears notch/status bar safe area', () => {
    render(<HarnessWithModalAndRoute />);

    const headerWash = screen.getByTestId('prayer-modal-header-wash');
    expect(headerWash.className).toContain('pt-[calc(var(--safe-top,0px)+14px)]');

    const schedulePanel = screen.getByTestId('prayer-modal-schedule-panel');
    expect(schedulePanel.className).toContain('pb-[calc(var(--safe-bottom,0px)+24px)]');

    const mobileBackBtn = screen.getByTestId('close-prayer-modal-btn');
    fireEvent.click(mobileBackBtn);
    expect(screen.queryByTestId('prayer-schedule-modal')).not.toBeInTheDocument();
    expect(screen.getByTestId('host-app-shell')).toBeInTheDocument();
  });

  it('returns history outcome when router state idx > 0 and no overlays remain', () => {
    const backSpy = vi.spyOn(window.history, 'back').mockImplementation(() => undefined);
    const originalState = window.history.state;
    window.history.replaceState({ ...(originalState || {}), idx: 2 }, '');

    try {
      expect(handleNativeBackRequest()).toBe('history');
      expect(backSpy).toHaveBeenCalledTimes(1);
    } finally {
      window.history.replaceState(originalState, '');
    }
  });
});
