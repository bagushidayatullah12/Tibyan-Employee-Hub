import { describe, it, expect, beforeEach } from 'vitest';
import {
  INDONESIA_PROVINCES,
  INDONESIA_REGENCIES,
  LOCATION_PRESETS,
  inferIndonesianTimezone,
  findNearestRegency,
  getDistrictsByRegencyId,
  getVillagesByDistrictId,
} from '../services/prayerLocationService';
import { usePrayerLocationStore } from '../stores/usePrayerLocationStore';
import { TIBYAN_DEFAULT_COORDINATES, TIBYAN_AKHWAT_COORDINATES } from '../utils/prayerAstronomy';

describe('prayerLocationService & usePrayerLocationStore', () => {
  beforeEach(() => {
    localStorage.clear();
    usePrayerLocationStore.getState().resetToTibyanDefault('IKHWAN');
  });

  describe('Administrative Hierarchy Datasets', () => {
    it('contains all 38 Indonesian provinces', () => {
      expect(INDONESIA_PROVINCES.length).toBe(38);
      expect(INDONESIA_PROVINCES.some((p) => p.name === 'Sumatera Utara')).toBe(true);
      expect(INDONESIA_PROVINCES.some((p) => p.name === 'DKI Jakarta')).toBe(true);
      expect(INDONESIA_PROVINCES.some((p) => p.name === 'Papua Barat Daya')).toBe(true);
    });

    it('contains all regencies for Sumatera Utara and major cities across Indonesia', () => {
      const sumutRegencies = INDONESIA_REGENCIES.filter((r) => r.provinceId === '12');
      expect(sumutRegencies.length).toBe(33);
      expect(sumutRegencies.some((r) => r.name.includes('Deli Serdang'))).toBe(true);
      expect(sumutRegencies.some((r) => r.name.includes('Medan'))).toBe(true);

      const jakartaRegencies = INDONESIA_REGENCIES.filter((r) => r.provinceId === '31');
      expect(jakartaRegencies.length).toBeGreaterThanOrEqual(5);
    });

    it('infers timezones correctly from longitude', () => {
      expect(inferIndonesianTimezone(98.67)).toEqual({ offset: 7, label: 'WIB' });
      expect(inferIndonesianTimezone(106.82)).toEqual({ offset: 7, label: 'WIB' });
      expect(inferIndonesianTimezone(119.43)).toEqual({ offset: 8, label: 'WITA' });
      expect(inferIndonesianTimezone(140.71)).toEqual({ offset: 9, label: 'WIT' });
    });

    it('finds nearest regency accurately based on coordinates', () => {
      // Near Medan / Deli Serdang
      const nearestMedan = findNearestRegency(3.59, 98.67);
      expect(nearestMedan.provinceId).toBe('12');
      expect(nearestMedan.name).toMatch(/(Deli Serdang|Medan)/);

      // Near Monas Jakarta
      const nearestJkt = findNearestRegency(-6.18, 106.83);
      expect(nearestJkt.provinceId).toBe('31');

      // Near Makassar
      const nearestMks = findNearestRegency(-5.15, 119.43);
      expect(nearestMks.name).toContain('Makassar');
      expect(nearestMks.timezoneLabel).toBe('WITA');
    });

    it('retrieves bundled districts and villages for Deli Serdang without network', async () => {
      const districts = await getDistrictsByRegencyId('1207');
      expect(districts.length).toBeGreaterThan(15);
      expect(districts.some((d) => d.name === 'Percut Sei Tuan')).toBe(true);

      const villages = await getVillagesByDistrictId('120701');
      expect(villages.length).toBeGreaterThan(5);
      expect(villages.some((v) => v.name === 'Bandar Klippa')).toBe(true);
    });
  });

  describe('usePrayerLocationStore State Management', () => {
    it('initializes to default Ponpes At Tibyan Ikhwan', () => {
      const state = usePrayerLocationStore.getState();
      expect(state.type).toBe('default');
      expect(state.isCustom).toBe(false);
      expect(state.displayNameId).toContain('Ponpes At Tibyan Ikhwan');
      expect(state.timezoneLabel).toBe('WIB');
      expect(state.latitude).toBeCloseTo(TIBYAN_DEFAULT_COORDINATES.latitude);
    });

    it('sets GPS location properly and persists to storage', () => {
      const store = usePrayerLocationStore.getState();
      const nearest = findNearestRegency(-6.1805, 106.8284);
      store.setGpsLocation(
        {
          latitude: -6.1805,
          longitude: 106.8284,
          accuracy: 15,
          inferredTimezoneOffset: 7,
          inferredTimezoneLabel: 'WIB',
        },
        nearest
      );

      const updated = usePrayerLocationStore.getState();
      expect(updated.type).toBe('gps');
      expect(updated.isCustom).toBe(true);
      expect(updated.displayNameId).toContain('GPS:');
      expect(updated.latitude).toBe(-6.1805);
      expect(updated.accuracyMeters).toBe(15);

      const stored = localStorage.getItem('tibyan:prayer-custom-location');
      expect(stored).not.toBeNull();
      expect(stored).toContain('-6.1805');
    });

    it('sets manual location hierarchy and persists to storage', () => {
      const store = usePrayerLocationStore.getState();
      store.setManualLocation({
        provinceId: '73',
        provinceName: 'Sulawesi Selatan',
        regencyId: '7371',
        regencyName: 'Kota Makassar',
        districtId: '737101',
        districtName: 'Kecamatan Mariso',
        latitude: -5.1477,
        longitude: 119.4327,
        timezoneOffset: 8,
        timezoneLabel: 'WITA',
      });

      const updated = usePrayerLocationStore.getState();
      expect(updated.type).toBe('manual');
      expect(updated.isCustom).toBe(true);
      expect(updated.regencyName).toBe('Kota Makassar');
      expect(updated.districtName).toBe('Kecamatan Mariso');
      expect(updated.timezoneLabel).toBe('WITA');
      expect(updated.timezoneOffset).toBe(8);
    });

    it('applies campus presets cleanly', () => {
      const store = usePrayerLocationStore.getState();
      const makassarPreset = LOCATION_PRESETS.find((p) => p.id === 'makassar_losari')!;
      store.applyPreset(makassarPreset);

      const updated = usePrayerLocationStore.getState();
      expect(updated.displayNameId).toBe(makassarPreset.nameId);
      expect(updated.timezoneLabel).toBe('WITA');
      expect(updated.latitude).toBe(makassarPreset.latitude);
    });

    it('resets back to At Tibyan default and clears custom storage', () => {
      const store = usePrayerLocationStore.getState();
      store.applyPreset(LOCATION_PRESETS[2]); // Jakarta
      expect(usePrayerLocationStore.getState().isCustom).toBe(true);

      store.resetToTibyanDefault('IKHWAN');
      const reset = usePrayerLocationStore.getState();
      expect(reset.isCustom).toBe(false);
      expect(reset.displayNameId).toContain('Ponpes At Tibyan Ikhwan');
      expect(localStorage.getItem('tibyan:prayer-custom-location')).toBeNull();

      // Reset to Akhwat branch
      store.resetToTibyanDefault('AKHWAT');
      const resetAkhwat = usePrayerLocationStore.getState();
      expect(resetAkhwat.latitude).toBeCloseTo(TIBYAN_AKHWAT_COORDINATES.latitude);
      expect(resetAkhwat.displayNameId).toContain('Ponpes At Tibyan Akhwat');
    });
  });
});
