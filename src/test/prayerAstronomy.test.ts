import { describe, it, expect } from 'vitest';
import {
  calculateAstronomicalPrayerTimes,
  calculateQibla,
  getJulianDay,
  getSunCoordinates,
  getHourAngle,
  getCardinalDirectionHint,
  TIBYAN_DEFAULT_COORDINATES,
} from '../utils/prayerAstronomy';

describe('prayerAstronomy — Pure Astronomical Calculations Engine', () => {
  it('correctly calculates Julian Day Number for known historical reference', () => {
    // 2000-01-01 12:00 UTC is JDN 2451545.0
    const jd = getJulianDay(2000, 1, 1);
    expect(Math.floor(jd)).toBe(2451544); // Midnight JDN
  });

  it('calculates Meeus solar declination within valid physical bounds [-23.5°, +23.5°]', () => {
    const jdSummerSolstice = getJulianDay(2026, 6, 21);
    const { declination: declSummer, equationOfTime: eotSummer } = getSunCoordinates(jdSummerSolstice);
    expect(declSummer).toBeGreaterThan(23.0);
    expect(declSummer).toBeLessThan(23.6);
    expect(typeof eotSummer).toBe('number');

    const jdWinterSolstice = getJulianDay(2026, 12, 21);
    const { declination: declWinter } = getSunCoordinates(jdWinterSolstice);
    expect(declWinter).toBeLessThan(-23.0);
    expect(declWinter).toBeGreaterThan(-23.6);
  });

  it('calculates hour angles correctly for standard solar altitudes', () => {
    // Equatorial solar noon: hour angle should be valid positive number
    const ha = getHourAngle(-0.833, 0, 0);
    expect(ha).toBeGreaterThan(5.8);
    expect(ha).toBeLessThan(6.2);
  });

  it('calculates full Kemenag RI prayer times for Ponpes At Tibyan Deli Serdang', () => {
    const testDate = new Date(2026, 10, 12); // 12 November 2026
    const result = calculateAstronomicalPrayerTimes(testDate, TIBYAN_DEFAULT_COORDINATES);

    // Verify chronological order: Tahajud < Imsak < Subuh < Syuruq < Dhuha < Dzuhur < Ashar < Maghrib < Isya
    expect(result.tahajudMinutes).toBeLessThan(result.imsakMinutes);
    expect(result.imsakMinutes).toBeLessThan(result.subuhMinutes);
    expect(result.subuhMinutes).toBeLessThan(result.syuruqMinutes);
    expect(result.syuruqMinutes).toBeLessThan(result.dhuhaMinutes);
    expect(result.dhuhaMinutes).toBeLessThan(result.dzuhurMinutes);
    expect(result.dzuhurMinutes).toBeLessThan(result.asharMinutes);
    expect(result.asharMinutes).toBeLessThan(result.maghribMinutes);
    expect(result.maghribMinutes).toBeLessThan(result.isyaMinutes);

    // Imsak is exactly Subuh - 10 minutes
    expect(result.subuhMinutes - result.imsakMinutes).toBe(10);

    // Subuh in Deli Serdang in November is typically ~04:45-05:05 (in minutes ~285-305)
    expect(result.subuhMinutes).toBeGreaterThanOrEqual(280);
    expect(result.subuhMinutes).toBeLessThanOrEqual(315);

    // Dzuhur in Deli Serdang is ~12:10-12:30 (in minutes ~730-750)
    expect(result.dzuhurMinutes).toBeGreaterThanOrEqual(720);
    expect(result.dzuhurMinutes).toBeLessThanOrEqual(760);

    // Maghrib in Deli Serdang is ~18:05-18:30 (in minutes ~1085-1110)
    expect(result.maghribMinutes).toBeGreaterThanOrEqual(1080);
    expect(result.maghribMinutes).toBeLessThanOrEqual(1125);
  });

  it('calculates prayer times for other Indonesian regions (Jakarta & Makassar WITA)', () => {
    const testDate = new Date(2026, 10, 12);
    // Jakarta Pusat (WIB, Lat -6.18, Lng 106.83)
    const jkt = calculateAstronomicalPrayerTimes(testDate, {
      latitude: -6.1805,
      longitude: 106.8284,
      timezoneOffset: 7,
    });
    expect(jkt.subuhMinutes).toBeGreaterThan(230); // ~04:05-04:20 WIB
    expect(jkt.subuhMinutes).toBeLessThan(275);
    expect(jkt.dzuhurMinutes).toBeGreaterThan(680); // ~11:35-11:55 WIB
    expect(jkt.dzuhurMinutes).toBeLessThan(730);

    // Makassar (WITA, Lat -5.15, Lng 119.43, TZ 8)
    const mks = calculateAstronomicalPrayerTimes(testDate, {
      latitude: -5.1477,
      longitude: 119.4327,
      timezoneOffset: 8,
    });
    expect(mks.subuhMinutes).toBeGreaterThan(240); // ~04:15-04:35 WITA
    expect(mks.subuhMinutes).toBeLessThan(285);
  });

  it('calculates Great-Circle Qibla direction and distance with precision', () => {
    // Deli Serdang: ~293°, ~6666 km
    const qiblaTibyan = calculateQibla(
      TIBYAN_DEFAULT_COORDINATES.latitude,
      TIBYAN_DEFAULT_COORDINATES.longitude
    );
    expect(qiblaTibyan.bearingDegrees).toBe(293);
    expect(qiblaTibyan.distanceKm).toBeGreaterThan(6600);
    expect(qiblaTibyan.distanceKm).toBeLessThan(6700);
    expect(qiblaTibyan.directionHintId).toContain('293° BBL');

    // Jakarta: ~295°, ~7920 km
    const qiblaJakarta = calculateQibla(-6.1754, 106.8272);
    expect(qiblaJakarta.bearingDegrees).toBe(295);
    expect(qiblaJakarta.distanceKm).toBeGreaterThan(7850);
    expect(qiblaJakarta.distanceKm).toBeLessThan(8000);

    // Makassar: ~292°, ~9148 km
    const qiblaMakassar = calculateQibla(-5.1477, 119.4327);
    expect(qiblaMakassar.bearingDegrees).toBe(292);
    expect(qiblaMakassar.distanceKm).toBeGreaterThan(9100);
    expect(qiblaMakassar.distanceKm).toBeLessThan(9350);
  });

  it('correctly maps bearing to Indonesian and Arabic cardinal hints', () => {
    const bbl = getCardinalDirectionHint(293);
    expect(bbl.hintId).toBe('BBL');
    expect(bbl.hintAr).toBe('شمال غرب');

    const barat = getCardinalDirectionHint(270);
    expect(barat.hintId).toBe('Barat');
    expect(barat.hintAr).toBe('غرب');

    const baratLaut = getCardinalDirectionHint(315);
    expect(baratLaut.hintId).toBe('Barat Laut');
  });
});
