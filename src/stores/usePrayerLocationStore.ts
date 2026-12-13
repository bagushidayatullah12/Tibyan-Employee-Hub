import { create } from 'zustand';
import {
  type Regency,
  type LocationPreset,
  type PrayerLocationConfig,
} from '../services/prayerLocationService';
import {
  TIBYAN_DEFAULT_COORDINATES,
  TIBYAN_AKHWAT_COORDINATES,
  type PrayerCoordinates,
} from '../utils/prayerAstronomy';

export interface PrayerLocationState {
  type: 'default' | 'gps' | 'manual';
  displayNameId: string;
  displayNameAr: string;
  provinceId?: string;
  provinceName?: string;
  regencyId?: string;
  regencyName?: string;
  districtId?: string;
  districtName?: string;
  villageId?: string;
  villageName?: string;
  latitude: number;
  longitude: number;
  timezoneOffset: number;
  timezoneLabel: 'WIB' | 'WITA' | 'WIT';
  accuracyMeters?: number;
  elevationMeters?: number;
  isCustom: boolean;
  isModalOpen: boolean;

  // Actions
  setModalOpen: (open: boolean) => void;
  setGpsLocation: (
    coords: {
      latitude: number;
      longitude: number;
      accuracy: number;
      elevationMeters?: number;
      inferredTimezoneOffset: number;
      inferredTimezoneLabel: 'WIB' | 'WITA' | 'WIT';
    },
    nearestRegency?: Regency
  ) => void;
  setManualLocation: (data: {
    provinceId: string;
    provinceName: string;
    regencyId: string;
    regencyName: string;
    districtId?: string;
    districtName?: string;
    villageId?: string;
    villageName?: string;
    latitude: number;
    longitude: number;
    timezoneOffset: number;
    timezoneLabel: 'WIB' | 'WITA' | 'WIT';
  }) => void;
  applyPreset: (preset: LocationPreset) => void;
  resetToTibyanDefault: (branch?: 'IKHWAN' | 'AKHWAT') => void;
  getActiveCoordinates: () => PrayerCoordinates;
}

const STORAGE_KEY = 'tibyan:prayer-custom-location';

const DEFAULT_IKHWAN_CONFIG: PrayerLocationConfig = {
  type: 'default',
  displayNameId: 'Ponpes At Tibyan Ikhwan (Deli Serdang)',
  displayNameAr: 'معهد التبيان بنين (ديلي سيردانغ)',
  provinceId: '12',
  provinceName: 'Sumatera Utara',
  regencyId: '1207',
  regencyName: 'Kabupaten Deli Serdang',
  districtId: '120701',
  districtName: 'Percut Sei Tuan',
  latitude: TIBYAN_DEFAULT_COORDINATES.latitude,
  longitude: TIBYAN_DEFAULT_COORDINATES.longitude,
  timezoneOffset: 7,
  timezoneLabel: 'WIB',
  updatedAt: new Date().toISOString(),
};

function loadStoredLocation(): PrayerLocationConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PrayerLocationConfig;
      if (
        typeof parsed.latitude === 'number' &&
        typeof parsed.longitude === 'number' &&
        !Number.isNaN(parsed.latitude) &&
        !Number.isNaN(parsed.longitude)
      ) {
        return parsed;
      }
    }
  } catch {
    // fallback
  }
  return DEFAULT_IKHWAN_CONFIG;
}

function persistLocation(config: PrayerLocationConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore
  }
}

const initial = loadStoredLocation();
const isInitiallyCustom = initial.type !== 'default';

export const usePrayerLocationStore = create<PrayerLocationState>((set, get) => ({
  type: initial.type,
  displayNameId: initial.displayNameId,
  displayNameAr: initial.displayNameAr,
  provinceId: initial.provinceId,
  provinceName: initial.provinceName,
  regencyId: initial.regencyId,
  regencyName: initial.regencyName,
  districtId: initial.districtId,
  districtName: initial.districtName,
  villageId: initial.villageId,
  villageName: initial.villageName,
  latitude: initial.latitude,
  longitude: initial.longitude,
  timezoneOffset: initial.timezoneOffset,
  timezoneLabel: initial.timezoneLabel,
  accuracyMeters: initial.accuracyMeters,
  elevationMeters: initial.elevationMeters,
  isCustom: isInitiallyCustom,
  isModalOpen: false,

  setModalOpen: (isModalOpen) => set({ isModalOpen }),

  setGpsLocation: (coords, nearestRegency) => {
    const regencyLabel = nearestRegency
      ? nearestRegency.name.replace(/^(Kabupaten|Kota)\s+/, '')
      : `${coords.latitude.toFixed(2)}°, ${coords.longitude.toFixed(2)}°`;

    const config: PrayerLocationConfig = {
      type: 'gps',
      displayNameId: `GPS: ${regencyLabel}`,
      displayNameAr: `موقع GPS: ${regencyLabel}`,
      provinceId: nearestRegency?.provinceId,
      regencyId: nearestRegency?.id,
      regencyName: nearestRegency?.name,
      latitude: coords.latitude,
      longitude: coords.longitude,
      timezoneOffset: coords.inferredTimezoneOffset,
      timezoneLabel: coords.inferredTimezoneLabel,
      accuracyMeters: coords.accuracy,
      elevationMeters: coords.elevationMeters,
      updatedAt: new Date().toISOString(),
    };

    persistLocation(config);
    set({
      type: 'gps',
      displayNameId: config.displayNameId,
      displayNameAr: config.displayNameAr,
      provinceId: config.provinceId,
      regencyId: config.regencyId,
      regencyName: config.regencyName,
      districtId: undefined,
      districtName: undefined,
      villageId: undefined,
      villageName: undefined,
      latitude: config.latitude,
      longitude: config.longitude,
      timezoneOffset: config.timezoneOffset,
      timezoneLabel: config.timezoneLabel,
      accuracyMeters: coords.accuracy,
      elevationMeters: coords.elevationMeters,
      isCustom: true,
      isModalOpen: false,
    });
  },

  setManualLocation: (data) => {
    const detailParts: string[] = [];
    if (data.villageName) detailParts.push(data.villageName);
    if (data.districtName) detailParts.push(data.districtName);
    detailParts.push(data.regencyName.replace(/^(Kabupaten|Kota)\s+/, ''));

    const displayNameId = detailParts.join(', ');
    const displayNameAr = `${data.regencyName.replace(/^(Kabupaten|Kota)\s+/, '')}`;

    const config: PrayerLocationConfig = {
      type: 'manual',
      displayNameId,
      displayNameAr,
      provinceId: data.provinceId,
      provinceName: data.provinceName,
      regencyId: data.regencyId,
      regencyName: data.regencyName,
      districtId: data.districtId,
      districtName: data.districtName,
      villageId: data.villageId,
      villageName: data.villageName,
      latitude: data.latitude,
      longitude: data.longitude,
      timezoneOffset: data.timezoneOffset,
      timezoneLabel: data.timezoneLabel,
      updatedAt: new Date().toISOString(),
    };

    persistLocation(config);
    set({
      type: 'manual',
      displayNameId,
      displayNameAr,
      provinceId: data.provinceId,
      provinceName: data.provinceName,
      regencyId: data.regencyId,
      regencyName: data.regencyName,
      districtId: data.districtId,
      districtName: data.districtName,
      villageId: data.villageId,
      villageName: data.villageName,
      latitude: data.latitude,
      longitude: data.longitude,
      timezoneOffset: data.timezoneOffset,
      timezoneLabel: data.timezoneLabel,
      accuracyMeters: undefined,
      elevationMeters: undefined,
      isCustom: true,
      isModalOpen: false,
    });
  },

  applyPreset: (preset) => {
    const isDefault = preset.id === 'tibyan_ikhwan';
    const config: PrayerLocationConfig = {
      type: isDefault ? 'default' : 'manual',
      displayNameId: preset.nameId,
      displayNameAr: preset.nameAr,
      provinceName: preset.provinceName,
      regencyName: preset.regencyName,
      districtName: preset.districtName,
      latitude: preset.latitude,
      longitude: preset.longitude,
      timezoneOffset: preset.timezoneOffset,
      timezoneLabel: preset.timezoneLabel,
      updatedAt: new Date().toISOString(),
    };

    if (isDefault) {
      localStorage.removeItem(STORAGE_KEY);
    } else {
      persistLocation(config);
    }

    set({
      type: isDefault ? 'default' : 'manual',
      displayNameId: preset.nameId,
      displayNameAr: preset.nameAr,
      provinceName: preset.provinceName,
      regencyName: preset.regencyName,
      districtName: preset.districtName,
      villageName: undefined,
      latitude: preset.latitude,
      longitude: preset.longitude,
      timezoneOffset: preset.timezoneOffset,
      timezoneLabel: preset.timezoneLabel,
      accuracyMeters: undefined,
      elevationMeters: undefined,
      isCustom: !isDefault,
      isModalOpen: false,
    });
  },

  resetToTibyanDefault: (branch = 'IKHWAN') => {
    const isAkhwat = branch === 'AKHWAT';
    const coords = isAkhwat ? TIBYAN_AKHWAT_COORDINATES : TIBYAN_DEFAULT_COORDINATES;

    localStorage.removeItem(STORAGE_KEY);

    set({
      type: 'default',
      displayNameId: coords.nameId,
      displayNameAr: coords.nameAr,
      provinceId: '12',
      provinceName: 'Sumatera Utara',
      regencyId: isAkhwat ? '1271' : '1207',
      regencyName: isAkhwat ? 'Kota Medan' : 'Kabupaten Deli Serdang',
      districtId: isAkhwat ? '127101' : '120701',
      districtName: isAkhwat ? 'Medan Kota' : 'Percut Sei Tuan',
      villageId: undefined,
      villageName: undefined,
      latitude: coords.latitude,
      longitude: coords.longitude,
      timezoneOffset: coords.timezoneOffset,
      timezoneLabel: 'WIB',
      accuracyMeters: undefined,
      isCustom: false,
      isModalOpen: false,
    });
  },

  getActiveCoordinates: () => {
    const s = get();
    return {
      latitude: s.latitude,
      longitude: s.longitude,
      timezoneOffset: s.timezoneOffset,
      elevation: s.elevationMeters ?? 27,
    };
  },
}));
