import { useCallback, useEffect, useRef, useState } from 'react';
import {
  normalizeDegrees,
  shortestSignedAngleDiff,
  type PrayerCoordinates,
} from '@/utils/prayerAstronomy';

export type CompassMode = 'sensor' | 'manual';
export type CompassSensorSource =
  | 'android-native'
  | 'web-absolute'
  | 'web-webkit'
  | 'web-relative'
  | 'none';
export type CompassPermissionState = 'prompt' | 'granted' | 'denied' | 'unsupported';

export interface NativeCompassEventDetail {
  heading: number;
  tiltDeg?: number;
  needsCalibration?: boolean;
  accuracyLevel?: number;
  hasSensor?: boolean;
}

interface ExtendedDeviceOrientationEvent extends DeviceOrientationEvent {
  webkitCompassHeading?: number;
  webkitCompassAccuracy?: number;
}

interface DeviceOrientationConstructorWithPermission {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

export interface UseQiblaCompassOptions {
  enabled: boolean;
  qiblaBearing: number;
  coordinates: PrayerCoordinates;
}

export interface UseQiblaCompassResult {
  mode: CompassMode;
  sensorSource: CompassSensorSource;
  sensorSupported: boolean;
  needsPermission: boolean;
  permissionState: CompassPermissionState;
  needsCalibration: boolean;
  isFlat: boolean;
  deviceHeadingDeg: number | null;
  manualFacingDeg: number;
  effectiveHeadingDeg: number;
  relativeQiblaDeg: number;
  deltaDegrees: number;
  isAligned: boolean;
  setMode: (mode: CompassMode) => void;
  setManualFacingDeg: (deg: number) => void;
  requestCompassPermission: () => Promise<CompassPermissionState>;
}

const ALIGNMENT_TOLERANCE_DEG = 5;
const SMOOTHING_ALPHA = 0.28;

function getScreenOrientationAngle(): number {
  if (typeof window === 'undefined') return 0;
  if (window.screen?.orientation && typeof window.screen.orientation.angle === 'number') {
    return window.screen.orientation.angle;
  }
  const legacyWin = window as unknown as { orientation?: unknown };
  return typeof legacyWin.orientation === 'number' ? legacyWin.orientation : 0;
}

function getIosPermissionRequester():
  | (() => Promise<'granted' | 'denied'>)
  | undefined {
  if (typeof window === 'undefined' || typeof DeviceOrientationEvent === 'undefined') {
    return undefined;
  }
  const ctor =
    DeviceOrientationEvent as unknown as DeviceOrientationConstructorWithPermission;
  return typeof ctor.requestPermission === 'function' ? ctor.requestPermission : undefined;
}

/**
 * Provides real-time Qibla compass heading from native Android hardware sensors
 * (magnetometer/rotation vector with declination) or Web DeviceOrientation APIs,
 * with iOS permission flow, circular smoothing, tilt monitoring, and manual/solar fallback.
 */
export function useQiblaCompass({
  enabled,
  qiblaBearing,
  coordinates,
}: UseQiblaCompassOptions): UseQiblaCompassResult {
  const hasNativeHardware =
    typeof window !== 'undefined' &&
    Boolean(window.TibyanNativeAndroid?.hasNativeCompassSensor?.());
  const iosRequester = getIosPermissionRequester();

  const [mode, setModeState] = useState<CompassMode>('manual');
  const [sensorSource, setSensorSource] = useState<CompassSensorSource>('none');
  const [permissionState, setPermissionState] = useState<CompassPermissionState>(() =>
    iosRequester ? 'prompt' : 'granted'
  );
  const [deviceHeadingDeg, setDeviceHeadingDeg] = useState<number | null>(null);
  const [manualFacingDeg, setManualFacingDegState] = useState<number>(0);
  const [needsCalibration, setNeedsCalibration] = useState<boolean>(false);
  const [isFlat, setIsFlat] = useState<boolean>(true);
  const [listenerNonce, setListenerNonce] = useState<number>(0);

  const smoothVectorRef = useRef<{ sin: number; cos: number } | null>(null);
  const userPinnedManualRef = useRef<boolean>(false);
  const wasAlignedRef = useRef<boolean>(false);

  const pushSmoothedHeading = useCallback(
    (
      rawDeg: number,
      source: CompassSensorSource,
      calibrationNeeded: boolean,
      flatEnough: boolean
    ) => {
      if (!Number.isFinite(rawDeg)) return;
      const rad = (normalizeDegrees(rawDeg) * Math.PI) / 180;
      const targetSin = Math.sin(rad);
      const targetCos = Math.cos(rad);

      const prev = smoothVectorRef.current;
      let nextSin: number;
      let nextCos: number;
      if (!prev) {
        nextSin = targetSin;
        nextCos = targetCos;
      } else {
        nextSin = prev.sin + SMOOTHING_ALPHA * (targetSin - prev.sin);
        nextCos = prev.cos + SMOOTHING_ALPHA * (targetCos - prev.cos);
        const norm = Math.hypot(nextSin, nextCos);
        if (norm > 1e-4) {
          nextSin /= norm;
          nextCos /= norm;
        }
      }
      smoothVectorRef.current = { sin: nextSin, cos: nextCos };

      const smoothed = Math.round(
        normalizeDegrees((Math.atan2(nextSin, nextCos) * 180) / Math.PI)
      ) % 360;

      setDeviceHeadingDeg(smoothed);
      setSensorSource(source);
      setNeedsCalibration(calibrationNeeded);
      setIsFlat(flatEnough);
      if (!userPinnedManualRef.current) {
        setModeState('sensor');
      }
    },
    []
  );

  // Start / stop sensors strictly while modal & compass widget are enabled
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') {
      smoothVectorRef.current = null;
      wasAlignedRef.current = false;
      try {
        window?.TibyanNativeAndroid?.stopCompass?.();
      } catch {
        // Ignore bridge cleanup error outside native webview
      }
      return;
    }

    const lat = coordinates.latitude;
    const lng = coordinates.longitude;
    const elev = coordinates.elevation ?? 27;
    const nativeBridge = window.TibyanNativeAndroid;
    const hasNative = Boolean(nativeBridge?.hasNativeCompassSensor?.());

    if (hasNative && nativeBridge?.startCompass) {
      nativeBridge.startCompass(lat, lng, elev);
    }

    const handleNativeCompass = (ev: Event) => {
      const detail = (ev as CustomEvent<NativeCompassEventDetail>).detail;
      if (!detail || typeof detail.heading !== 'number') return;
      const flat = typeof detail.tiltDeg === 'number' ? detail.tiltDeg <= 32 : true;
      pushSmoothedHeading(
        detail.heading,
        'android-native',
        Boolean(detail.needsCalibration),
        flat
      );
    };

    let receivedAbsoluteEvent = false;
    const handleOrientation = (ev: Event, isAbsoluteChannel: boolean) => {
      if (hasNative) return; // Native hardware fusion is strictly preferred over WebView events
      const e = ev as ExtendedDeviceOrientationEvent;
      if (!isAbsoluteChannel && receivedAbsoluteEvent) return;

      const screenAngle = getScreenOrientationAngle();

      // iOS / WebKit direct clockwise True-North compass heading
      if (typeof e.webkitCompassHeading === 'number' && !Number.isNaN(e.webkitCompassHeading)) {
        const heading = normalizeDegrees(e.webkitCompassHeading + screenAngle);
        const lowAcc =
          typeof e.webkitCompassAccuracy === 'number' &&
          (e.webkitCompassAccuracy < 0 || e.webkitCompassAccuracy > 25);
        const flat =
          typeof e.beta === 'number' && typeof e.gamma === 'number'
            ? Math.abs(e.beta) <= 42 && Math.abs(e.gamma) <= 42
            : true;
        pushSmoothedHeading(heading, 'web-webkit', lowAcc, flat);
        return;
      }

      if (typeof e.alpha !== 'number' || Number.isNaN(e.alpha)) {
        return; // Desktop browsers often emit empty null DeviceOrientationEvent frames
      }

      const isTrueNorth = isAbsoluteChannel || e.absolute === true;
      if (isAbsoluteChannel) {
        receivedAbsoluteEvent = true;
      }

      const heading = normalizeDegrees(360 - e.alpha + screenAngle);
      const flat =
        typeof e.beta === 'number' && typeof e.gamma === 'number'
          ? Math.abs(e.beta) <= 42 && Math.abs(e.gamma) <= 42
          : true;

      pushSmoothedHeading(
        heading,
        isTrueNorth ? 'web-absolute' : 'web-relative',
        !isTrueNorth,
        flat
      );
    };

    const onAbsOrientation = (ev: Event) => handleOrientation(ev, true);
    const onRelOrientation = (ev: Event) => handleOrientation(ev, false);

    window.addEventListener('tibyan:native-compass', handleNativeCompass);

    // Only attach web listeners if iOS permission is already granted or not required
    const canAttachWebListeners = !iosRequester || permissionState === 'granted';
    if (canAttachWebListeners) {
      window.addEventListener('deviceorientationabsolute', onAbsOrientation, true);
      window.addEventListener('deviceorientation', onRelOrientation, true);
    }

    return () => {
      window.removeEventListener('tibyan:native-compass', handleNativeCompass);
      window.removeEventListener('deviceorientationabsolute', onAbsOrientation, true);
      window.removeEventListener('deviceorientation', onRelOrientation, true);
      try {
        window.TibyanNativeAndroid?.stopCompass?.();
      } catch {
        // Ignore bridge cleanup error
      }
    };
  }, [
    enabled,
    coordinates.latitude,
    coordinates.longitude,
    coordinates.elevation,
    iosRequester,
    permissionState,
    listenerNonce,
    pushSmoothedHeading,
  ]);

  const setMode = useCallback((nextMode: CompassMode) => {
    userPinnedManualRef.current = nextMode === 'manual';
    setModeState(nextMode);
  }, []);

  const setManualFacingDeg = useCallback((deg: number) => {
    userPinnedManualRef.current = true;
    setModeState('manual');
    setManualFacingDegState(Math.round(normalizeDegrees(deg)) % 360);
  }, []);

  const requestCompassPermission = useCallback(async (): Promise<CompassPermissionState> => {
    userPinnedManualRef.current = false;
    const requester = getIosPermissionRequester();
    if (!requester) {
      setPermissionState('granted');
      setListenerNonce((n) => n + 1);
      if (deviceHeadingDeg !== null) {
        setModeState('sensor');
      }
      return 'granted';
    }
    try {
      const result = await requester();
      const next: CompassPermissionState = result === 'granted' ? 'granted' : 'denied';
      setPermissionState(next);
      if (next === 'granted') {
        setListenerNonce((n) => n + 1);
      }
      return next;
    } catch {
      setPermissionState('denied');
      return 'denied';
    }
  }, [deviceHeadingDeg]);

  const sensorSupported =
    hasNativeHardware || sensorSource !== 'none' || Boolean(iosRequester);
  const needsPermission = Boolean(iosRequester) && permissionState === 'prompt';

  const activeSensorReady = mode === 'sensor' && deviceHeadingDeg !== null;
  const effectiveHeadingDeg = activeSensorReady ? deviceHeadingDeg : manualFacingDeg;
  const relativeQiblaDeg = Math.round(normalizeDegrees(qiblaBearing - effectiveHeadingDeg)) % 360;
  const deltaDegrees = Math.round(shortestSignedAngleDiff(qiblaBearing, effectiveHeadingDeg));
  const isAligned = Math.abs(deltaDegrees) <= ALIGNMENT_TOLERANCE_DEG;

  // One-shot haptic cue when user aligns live compass onto Ka'bah direction
  useEffect(() => {
    if (!enabled || !activeSensorReady) {
      wasAlignedRef.current = false;
      return;
    }
    if (isAligned && !wasAlignedRef.current && typeof navigator !== 'undefined') {
      try {
        navigator.vibrate?.(35);
      } catch {
        // Ignore vibration restriction
      }
    }
    wasAlignedRef.current = isAligned;
  }, [enabled, activeSensorReady, isAligned]);

  return {
    mode: activeSensorReady ? 'sensor' : 'manual',
    sensorSource,
    sensorSupported,
    needsPermission,
    permissionState,
    needsCalibration,
    isFlat,
    deviceHeadingDeg,
    manualFacingDeg,
    effectiveHeadingDeg,
    relativeQiblaDeg,
    deltaDegrees,
    isAligned,
    setMode,
    setManualFacingDeg,
    requestCompassPermission,
  };
}
