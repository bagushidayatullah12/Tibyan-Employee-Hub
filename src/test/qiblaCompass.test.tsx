import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  calculateQibla,
  calculateSolarPosition,
  getCardinalDirectionHint,
  normalizeDegrees,
  shortestSignedAngleDiff,
  TIBYAN_DEFAULT_COORDINATES,
} from '@/utils/prayerAstronomy';
import { getTibyanQiblaInfo } from '@/utils/prayerTimes';
import { QiblaCompassWidget } from '@/components/layout/QiblaCompassWidget';
import { PrayerScheduleModal } from '@/components/layout/PrayerScheduleModal';
import { usePrayerLocationStore } from '@/stores/usePrayerLocationStore';
import { useUIStore } from '@/stores/useUIStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { DEMO_INSTITUTIONS, DEMO_USERS } from '@/modules/auth/demoUsers';

describe('Real Qibla Compass Engine & Interactive Widget', () => {
  const originalGeolocation = navigator.geolocation;
  const originalScreenOrientation = window.screen.orientation;

  beforeEach(() => {
    cleanup();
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
  });

  afterEach(() => {
    cleanup();
    delete window.TibyanNativeAndroid;
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: originalGeolocation,
    });
    Object.defineProperty(window.screen, 'orientation', {
      configurable: true,
      value: originalScreenOrientation,
    });
    vi.restoreAllMocks();
  });

  describe('Astronomical & Vector Math Helpers', () => {
    it('normalizes arbitrary angles and computes shortest signed rotation delta', () => {
      expect(normalizeDegrees(0)).toBe(0);
      expect(normalizeDegrees(-67)).toBe(293);
      expect(normalizeDegrees(725)).toBe(5);

      expect(shortestSignedAngleDiff(293, 0)).toBe(-67);
      expect(shortestSignedAngleDiff(10, 350)).toBe(20);
      expect(shortestSignedAngleDiff(350, 10)).toBe(-20);
      expect(shortestSignedAngleDiff(293, 293)).toBe(0);
    });

    it('resolves all compass cardinal sectors instead of collapsing to BBL', () => {
      expect(getCardinalDirectionHint(0).hintId).toBe('Utara');
      expect(getCardinalDirectionHint(45).hintId).toBe('Timur Laut');
      expect(getCardinalDirectionHint(90).hintId).toBe('Timur');
      expect(getCardinalDirectionHint(136).hintId).toBe('Tenggara');
      expect(getCardinalDirectionHint(180).hintId).toBe('Selatan');
      expect(getCardinalDirectionHint(225).hintId).toBe('Barat Daya');
      expect(getCardinalDirectionHint(270).hintId).toBe('Barat');
      expect(getCardinalDirectionHint(293).hintId).toBe('BBL');
      expect(getCardinalDirectionHint(315).hintId).toBe('Barat Laut');

      // Cairo to Makkah faces Southeast (~136 deg)
      const cairoQibla = calculateQibla(30.0444, 31.2357);
      expect(cairoQibla.bearingDegrees).toBeGreaterThanOrEqual(132);
      expect(cairoQibla.bearingDegrees).toBeLessThanOrEqual(140);
      expect(cairoQibla.directionHintId).toContain('Tenggara');
    });

    it('calculates realistic solar azimuth and elevation for daytime vs night in Deli Serdang', () => {
      // 08:30 WIB on 13 Nov 2026 => 01:30 UTC (Morning sun in East-Southeast)
      const morning = new Date('2026-11-13T01:30:00.000Z');
      const morningSun = calculateSolarPosition(morning, TIBYAN_DEFAULT_COORDINATES);
      expect(morningSun.isDaylight).toBe(true);
      expect(morningSun.altitudeDegrees).toBeGreaterThan(15);
      expect(morningSun.azimuthDegrees).toBeGreaterThan(75);
      expect(morningSun.azimuthDegrees).toBeLessThan(140);

      // 16:30 WIB on 13 Nov 2026 => 09:30 UTC (Afternoon sun in West-Southwest)
      const afternoon = new Date('2026-11-13T09:30:00.000Z');
      const afternoonSun = calculateSolarPosition(afternoon, TIBYAN_DEFAULT_COORDINATES);
      expect(afternoonSun.isDaylight).toBe(true);
      expect(afternoonSun.altitudeDegrees).toBeGreaterThan(5);
      expect(afternoonSun.azimuthDegrees).toBeGreaterThan(220);
      expect(afternoonSun.azimuthDegrees).toBeLessThan(285);

      // 00:00 WIB => 17:00 UTC previous day (Nighttime, sun well below horizon)
      const midnight = new Date('2026-11-12T17:00:00.000Z');
      const nightSun = calculateSolarPosition(midnight, TIBYAN_DEFAULT_COORDINATES);
      expect(nightSun.isDaylight).toBe(false);
      expect(nightSun.altitudeDegrees).toBeLessThan(0);
    });
  });

  describe('Interactive Desktop & Solar Fallback Widget', () => {
    it('renders dynamic SVG geometry matching true 293 deg bearing (not frozen at 12 oclock)', () => {
      const noonWib = new Date('2026-11-13T09:00:00.000Z'); // 16:00 WIB daylight
      const qiblaInfo = getTibyanQiblaInfo(TIBYAN_DEFAULT_COORDINATES);

      render(
        <QiblaCompassWidget
          qiblaInfo={qiblaInfo}
          coordinates={TIBYAN_DEFAULT_COORDINATES}
          now={noonWib}
          remainingText="Tersisa 1 jam"
          isAr={false}
          isActive={true}
          onOpenLocationModal={vi.fn()}
        />
      );

      const gauge = screen.getByTestId('qibla-compass-gauge');
      expect(gauge.getAttribute('data-compass-mode')).toBe('manual');
      expect(gauge.getAttribute('data-qibla-bearing')).toBe('293');
      expect(gauge.getAttribute('data-relative-qibla')).toBe('293');

      // Needle points toward 293 deg relative to North-up dial, NOT static 0 deg
      const needle = screen.getByTestId('qibla-needle-pointer');
      expect(needle.getAttribute('style')).toContain('rotate(293deg)');

      // Kaaba medallion orbits dynamically to WNW (left < 50% of 236px width)
      const kaabaMarker = screen.getByTestId('qibla-kaaba-marker');
      const leftPx = parseFloat(kaabaMarker.style.left);
      expect(leftPx).toBeLessThan(80);

      // Dynamic solar marker & solar sighting instruction present during daylight
      expect(screen.getByTestId('qibla-solar-marker')).toBeInTheDocument();
      const solarGuide = screen.getByTestId('qibla-solar-guide');
      expect(solarGuide.textContent).toContain('Matahari di');
      expect(solarGuide.textContent).toContain('Kiblat');

      // Static hardcoded SVG arc must not appear; dynamic arc starts at top center (118, 40)
      const sectorArc = screen.getByTestId('qibla-sector-arc');
      expect(sectorArc.getAttribute('d')).toMatch(/^M 118 40 A 82 82/);
    });

    it('rotates compass rose, needle, and Kaaba marker interactively via manual facing dial and Sun preset', () => {
      const afternoonWib = new Date('2026-11-13T09:00:00.000Z');
      const qiblaInfo = getTibyanQiblaInfo(TIBYAN_DEFAULT_COORDINATES);

      render(
        <QiblaCompassWidget
          qiblaInfo={qiblaInfo}
          coordinates={TIBYAN_DEFAULT_COORDINATES}
          now={afternoonWib}
          remainingText="Tersisa 20 menit"
          isAr={false}
          isActive={true}
          onOpenLocationModal={vi.fn()}
        />
      );

      // Open interactive facing panel
      fireEvent.click(screen.getByTestId('btn-toggle-manual-dial'));
      expect(screen.getByTestId('qibla-manual-dial-panel')).toBeInTheDocument();

      // Rotate facing azimuth to 293 deg (aligned with Qibla)
      const slider = screen.getByTestId('qibla-manual-slider');
      fireEvent.change(slider, { target: { value: '293' } });

      expect(screen.getByTestId('qibla-compass-gauge').getAttribute('data-relative-qibla')).toBe('0');
      expect(screen.getByTestId('qibla-needle-pointer').getAttribute('style')).toContain('rotate(0deg)');
      expect(screen.getByTestId('qibla-direction-status').textContent).toContain('Simulasi sejajar Kiblat');

      // Align facing toward the astronomical Sun azimuth button
      const solarPos = calculateSolarPosition(afternoonWib, TIBYAN_DEFAULT_COORDINATES);
      fireEvent.click(screen.getByTestId('btn-align-facing-sun'));
      const expectedRelative = Math.round(normalizeDegrees(293 - solarPos.azimuthDegrees)) % 360;
      expect(screen.getByTestId('qibla-compass-gauge').getAttribute('data-relative-qibla')).toBe(
        String(expectedRelative)
      );
    });
  });

  describe('Live Hardware Sensor Integration (Android Native Bridge & Web Orientation)', () => {
    it('binds Android native compass bridge lifecycle and tracks live magnetometer readings', () => {
      const startCompass = vi.fn();
      const stopCompass = vi.fn();
      window.TibyanNativeAndroid = {
        showHeadsUp: vi.fn(),
        syncUserContext: vi.fn(),
        markNotificationSeen: vi.fn(),
        openNotificationSettings: vi.fn(),
        isNativeApk: () => true,
        hasNativeCompassSensor: () => true,
        startCompass,
        stopCompass,
      };

      const qiblaInfo = getTibyanQiblaInfo(TIBYAN_DEFAULT_COORDINATES);
      const { unmount } = render(
        <QiblaCompassWidget
          qiblaInfo={qiblaInfo}
          coordinates={{ ...TIBYAN_DEFAULT_COORDINATES, elevation: 32 }}
          now={new Date('2026-11-13T17:00:00.000Z')}
          remainingText="Malam"
          isAr={false}
          isActive={true}
          onOpenLocationModal={vi.fn()}
        />
      );

      expect(startCompass).toHaveBeenCalledWith(
        TIBYAN_DEFAULT_COORDINATES.latitude,
        TIBYAN_DEFAULT_COORDINATES.longitude,
        32
      );

      // Dispatch hardware heading pointing directly at Ka'bah (293 deg)
      act(() => {
        window.dispatchEvent(
          new CustomEvent('tibyan:native-compass', {
            detail: { heading: 293, tiltDeg: 5, needsCalibration: false },
          })
        );
      });

      const gauge = screen.getByTestId('qibla-compass-gauge');
      expect(gauge.getAttribute('data-compass-mode')).toBe('sensor');
      expect(gauge.getAttribute('data-relative-qibla')).toBe('0');
      expect(screen.getByTestId('qibla-mode-badge').textContent).toContain('Kompas Live • 293°');
      expect(screen.getByTestId('qibla-direction-status').textContent).toContain('Tepat Mengarah Kiblat');

      // Tilting device steeply (> 32 deg) displays flatness warning
      act(() => {
        window.dispatchEvent(
          new CustomEvent('tibyan:native-compass', {
            detail: { heading: 200, tiltDeg: 48, needsCalibration: false },
          })
        );
      });
      expect(screen.getByText(/Pegang ponsel mendatar/i)).toBeInTheDocument();

      unmount();
      expect(stopCompass).toHaveBeenCalled();
    });

    it('reads W3C deviceorientationabsolute events and ignores empty desktop alpha=null frames', () => {
      const qiblaInfo = getTibyanQiblaInfo(TIBYAN_DEFAULT_COORDINATES);
      render(
        <QiblaCompassWidget
          qiblaInfo={qiblaInfo}
          coordinates={TIBYAN_DEFAULT_COORDINATES}
          now={new Date('2026-11-13T05:00:00.000Z')}
          remainingText="Siang"
          isAr={false}
          isActive={true}
          onOpenLocationModal={vi.fn()}
        />
      );

      // Desktop Chrome emits null alpha events -> must keep manual mode cleanly
      act(() => {
        const emptyEv = new Event('deviceorientation') as Event & {
          alpha: number | null;
          absolute: boolean;
        };
        Object.assign(emptyEv, { alpha: null, absolute: false });
        window.dispatchEvent(emptyEv);
      });
      expect(screen.getByTestId('qibla-compass-gauge').getAttribute('data-compass-mode')).toBe('manual');

      // Real mobile deviceorientationabsolute with alpha=67 -> 360 - 67 = 293 deg clockwise True North
      act(() => {
        const absEv = new Event('deviceorientationabsolute') as Event & {
          alpha: number;
          beta: number;
          gamma: number;
          absolute: boolean;
        };
        Object.assign(absEv, { alpha: 67, beta: 2, gamma: -1, absolute: true });
        window.dispatchEvent(absEv);
      });

      const gauge = screen.getByTestId('qibla-compass-gauge');
      expect(gauge.getAttribute('data-compass-mode')).toBe('sensor');
      expect(gauge.getAttribute('data-relative-qibla')).toBe('0');
      expect(screen.getByTestId('qibla-needle-pointer').getAttribute('style')).toContain('rotate(0deg)');
    });
  });

  describe('Live GPS Sync & PrayerScheduleModal Integration', () => {
    it('updates coordinates, elevation, Qibla bearing, and distance when syncing GPS inside PrayerScheduleModal', async () => {
      const mockGetCurrentPosition = vi.fn((success: PositionCallback) => {
        success({
          coords: {
            latitude: -6.2088,
            longitude: 106.8456,
            accuracy: 14,
            altitude: 19,
            altitudeAccuracy: 5,
            heading: null,
            speed: null,
            toJSON: () => ({}),
          },
          timestamp: Date.now(),
          toJSON: () => ({}),
        } as GeolocationPosition);
      });

      Object.defineProperty(navigator, 'geolocation', {
        configurable: true,
        value: {
          getCurrentPosition: mockGetCurrentPosition,
          watchPosition: vi.fn(),
          clearWatch: vi.fn(),
        },
      });

      render(
        <PrayerScheduleModal
          isOpen={true}
          onClose={vi.fn()}
          referenceDate={new Date('2026-11-13T04:00:00.000Z')}
        />
      );

      // Initially Deli Serdang (293 deg)
      expect(screen.getByTestId('qibla-compass-gauge').getAttribute('data-qibla-bearing')).toBe('293');

      await act(async () => {
        fireEvent.click(screen.getByTestId('btn-qibla-gps-sync'));
      });

      expect(mockGetCurrentPosition).toHaveBeenCalledTimes(1);

      // Location store now holds GPS elevation & Jakarta coordinates (~295 deg Qibla)
      const activeCoords = usePrayerLocationStore.getState().getActiveCoordinates();
      expect(activeCoords.latitude).toBeCloseTo(-6.2088, 3);
      expect(activeCoords.longitude).toBeCloseTo(106.8456, 3);
      expect(activeCoords.elevation).toBe(19);

      const expectedJakartaBearing = calculateQibla(-6.2088, 106.8456).bearingDegrees;
      expect(screen.getByTestId('qibla-compass-gauge').getAttribute('data-qibla-bearing')).toBe(
        String(expectedJakartaBearing)
      );
      expect(screen.getByTestId('qibla-gps-status').textContent).toContain('-6.209');
      expect(screen.getByText(/19 m di atas permukaan laut/i)).toBeInTheDocument();
    });

    it('renders curved perimeter telemetry textPaths, pure-white unboxed Qibla dial visuals, non-truncated prayer rows, and clean bottom push control layout', () => {
      render(
        <PrayerScheduleModal
          isOpen={true}
          onClose={vi.fn()}
          // 2026-11-13 22:30Z => 2026-11-14 05:30 WIB (next prayer = Syuruq ~06:09 WIB)
          referenceDate={new Date('2026-11-13T22:30:00.000Z')}
        />
      );

      const gauge = screen.getByTestId('qibla-compass-gauge');
      const textPaths = gauge.querySelectorAll('textPath');
      expect(textPaths.length).toBeGreaterThanOrEqual(3);

      const sectorArc = screen.getByTestId('qibla-sector-arc');
      expect(sectorArc.getAttribute('stroke')).toBe('#FFFFFF');

      const bearingDot = screen.getByTestId('qibla-bearing-dot');
      expect(bearingDot.getAttribute('fill')).toBe('#DF8518');

      const needle = screen.getByTestId('qibla-needle-pointer');
      expect(needle.getAttribute('class')).toContain('text-white');

      const wash = screen.getByTestId('prayer-modal-header-wash');
      expect(wash.className).toContain('border-b-0');

      // Minimalist & simplified Qibla lower telemetry assertions
      const modeBadge = screen.getByTestId('qibla-mode-badge');
      expect(modeBadge.textContent).toContain('Mode Utara (U = 0°)');
      expect(modeBadge.textContent).not.toContain('Tersisa');

      const solarGuide = screen.getByTestId('qibla-solar-guide');
      expect(solarGuide.className).not.toContain('rounded-full');
      expect(solarGuide.className).not.toContain('border-[var(--nx-hairline)]');

      const actionBar = screen.getByTestId('qibla-action-bar');
      expect(actionBar.className).toContain('rounded-full');
      expect(actionBar.className).toContain('border-[var(--nx-hairline)]');

      const dateHeader = screen.getByTestId('modal-hijri-date-header');
      expect(dateHeader.className).toContain('border-t');
      expect(dateHeader).toContainElement(screen.getByTestId('modal-prayer-phase-badge'));

      const activePill = screen.getByTestId('active-prayer-pill');
      expect(activePill).toHaveTextContent('Syuruq');
      expect(activePill.className).toContain('border-[var(--nx-hairline)]');
      expect(activePill.className).not.toContain('border-[var(--nx-ink)]');

      const pushBar = screen.getByTestId('prayer-push-control-bar');
      expect(pushBar).toHaveTextContent('Push Notifikasi Sholat 5 Waktu');
      // Push bar appears cleanly below the prayer rows so date flows directly into prayer times
      expect(
        Boolean(activePill.compareDocumentPosition(pushBar) & Node.DOCUMENT_POSITION_FOLLOWING)
      ).toBe(true);
    });
  });
});
