// [Prinsip: 15. Contextual Inquiry] - Deteksi lingkungan nyata (konektivitas jaringan, Save-Data, kontras tinggi sistem, preferensi gerak, dan daya).
// [Prinsip: 05. User-Centered Design] - Sinkronisasi preferensi lokal pengguna ke atribut DOM root untuk aksesibilitas adaptif.

import { useState, useEffect } from 'react';
import type {
  FontScale,
  InterfaceDensity,
  ReducedMotionPreference,
  UxEnvironmentNetworkQuality,
  UxEnvironmentSnapshot,
} from '../types/ux';

interface NetworkInformationLike {
  effectiveType?: string;
  saveData?: boolean;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

interface BatteryManagerLike {
  level: number;
  charging: boolean;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

function readNavigatorConnection(): NetworkInformationLike | undefined {
  if (typeof navigator === 'undefined') return undefined;
  const nav = navigator as Navigator & {
    connection?: NetworkInformationLike;
    mozConnection?: NetworkInformationLike;
    webkitConnection?: NetworkInformationLike;
  };
  return nav.connection || nav.mozConnection || nav.webkitConnection;
}

function resolveNetworkQuality(isOnline: boolean, effectiveType: string): UxEnvironmentNetworkQuality {
  if (!isOnline) return 'offline';
  if (effectiveType === 'slow-2g' || effectiveType === '2g') return 'slow';
  if (effectiveType === '3g') return 'moderate';
  return 'fast';
}

function safeMatchMedia(query: string): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  try {
    return window.matchMedia(query).matches;
  } catch {
    return false;
  }
}

export function applyUxPreferencesToDom(options: {
  highContrast: boolean;
  reducedMotionPreference: ReducedMotionPreference;
  interfaceDensity: InterfaceDensity;
  fontScale: FontScale;
  snapshot?: UxEnvironmentSnapshot;
}): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;

  const effectiveHighContrast =
    options.highContrast || Boolean(options.snapshot?.systemHighContrast);
  root.setAttribute('data-high-contrast', effectiveHighContrast ? 'true' : 'false');

  const resolvedMotion =
    options.reducedMotionPreference === 'system'
      ? options.snapshot?.systemReducedMotion
        ? 'reduce'
        : 'no-preference'
      : options.reducedMotionPreference;
  root.setAttribute('data-reduced-motion', resolvedMotion);

  root.setAttribute('data-ux-density', options.interfaceDensity);
  root.setAttribute('data-font-scale', options.fontScale);

  if (options.snapshot) {
    root.setAttribute('data-network-quality', options.snapshot.networkQuality);
    root.setAttribute('data-save-data', options.snapshot.saveData ? 'true' : 'false');
    root.setAttribute('data-low-power', options.snapshot.lowPowerMode ? 'true' : 'false');
  }
}

export function useUxEnvironment(preferences?: {
  highContrast: boolean;
  reducedMotionPreference: ReducedMotionPreference;
  interfaceDensity: InterfaceDensity;
  fontScale: FontScale;
}): UxEnvironmentSnapshot {
  const readInitial = (): UxEnvironmentSnapshot => {
    const conn = readNavigatorConnection();
    const isOnline = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
    const effectiveType = conn?.effectiveType || '4g';
    const saveData = Boolean(conn?.saveData);
    const systemReducedMotion = safeMatchMedia('(prefers-reduced-motion: reduce)');
    const systemHighContrast = safeMatchMedia('(prefers-contrast: more)');
    return {
      isOnline,
      networkQuality: resolveNetworkQuality(isOnline, effectiveType),
      effectiveType,
      saveData,
      systemReducedMotion,
      systemHighContrast,
      lowPowerMode: false,
      ambientContrastBoost: systemHighContrast,
    };
  };

  const [snapshot, setSnapshot] = useState<UxEnvironmentSnapshot>(readInitial);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const refresh = (batteryLow?: boolean) => {
      const conn = readNavigatorConnection();
      const isOnline = navigator.onLine !== false;
      const effectiveType = conn?.effectiveType || '4g';
      const saveData = Boolean(conn?.saveData);
      const systemReducedMotion = safeMatchMedia('(prefers-reduced-motion: reduce)');
      const systemHighContrast = safeMatchMedia('(prefers-contrast: more)');

      setSnapshot((prev) => ({
        isOnline,
        networkQuality: resolveNetworkQuality(isOnline, effectiveType),
        effectiveType,
        saveData,
        systemReducedMotion,
        systemHighContrast,
        lowPowerMode: batteryLow !== undefined ? batteryLow : prev.lowPowerMode,
        ambientContrastBoost: systemHighContrast,
      }));
    };

    const onOnline = () => refresh();
    const onOffline = () => refresh();
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    const conn = readNavigatorConnection();
    const onConnChange = () => refresh();
    conn?.addEventListener?.('change', onConnChange);

    const motionMq =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    const contrastMq =
      typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-contrast: more)') : null;

    const onMediaChange = () => refresh();
    motionMq?.addEventListener?.('change', onMediaChange);
    contrastMq?.addEventListener?.('change', onMediaChange);

    let batteryObj: BatteryManagerLike | undefined;
    const onBatteryChange = () => {
      if (!batteryObj) return;
      const low = !batteryObj.charging && batteryObj.level <= 0.2;
      refresh(low);
    };

    const navWithBattery = navigator as Navigator & {
      getBattery?: () => Promise<BatteryManagerLike>;
    };
    if (typeof navWithBattery.getBattery === 'function') {
      navWithBattery
        .getBattery()
        .then((bat) => {
          batteryObj = bat;
          const low = !bat.charging && bat.level <= 0.2;
          if (low) refresh(true);
          bat.addEventListener?.('levelchange', onBatteryChange);
          bat.addEventListener?.('chargingchange', onBatteryChange);
        })
        .catch(() => {
          // Browser membatasi Battery API
        });
    }

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      conn?.removeEventListener?.('change', onConnChange);
      motionMq?.removeEventListener?.('change', onMediaChange);
      contrastMq?.removeEventListener?.('change', onMediaChange);
      batteryObj?.removeEventListener?.('levelchange', onBatteryChange);
      batteryObj?.removeEventListener?.('chargingchange', onBatteryChange);
    };
  }, []);

  useEffect(() => {
    if (!preferences) return;
    applyUxPreferencesToDom({
      ...preferences,
      snapshot,
    });
  }, [preferences, snapshot]);

  return snapshot;
}
