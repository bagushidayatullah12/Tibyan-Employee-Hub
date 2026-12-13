/**
 * Pure Astronomical Calculation Engine for Islamic Prayer Times & Qibla Direction
 * Based on Jean Meeus Solar Coordinates & Kemenag RI (Kementerian Agama RI) Standards.
 * Zero UI side-effects, 100% deterministic and offline.
 */

const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;

export const KAABA_COORDINATES = {
  latitude: 21.422477,
  longitude: 39.826182,
} as const;

export const TIBYAN_DEFAULT_COORDINATES = {
  latitude: 3.5952,
  longitude: 98.6722,
  timezoneOffset: 7, // UTC+7 (WIB)
  elevation: 27,
  nameId: 'Ponpes At Tibyan Ikhwan (Deli Serdang)',
  nameAr: 'معهد التبيan بنين (ديلي سيردانغ)',
} as const;

export const TIBYAN_AKHWAT_COORDINATES = {
  latitude: 3.5852,
  longitude: 98.6655,
  timezoneOffset: 7, // UTC+7 (WIB)
  elevation: 25,
  nameId: 'Ponpes At Tibyan Akhwat (Medan)',
  nameAr: 'معهد التبيان بنات (ميدان)',
} as const;

export interface PrayerCoordinates {
  latitude: number;
  longitude: number;
  timezoneOffset?: number; // 7, 8, 9, etc.
  elevation?: number; // meters above sea level
}

export interface AstronomicalPrayerTimesResult {
  tahajudMinutes: number;
  imsakMinutes: number;
  subuhMinutes: number;
  syuruqMinutes: number;
  dhuhaMinutes: number;
  dzuhurMinutes: number;
  asharMinutes: number;
  maghribMinutes: number;
  isyaMinutes: number;
  solarNoonMinutes: number;
  equationOfTimeMinutes: number;
  sunDeclinationDegrees: number;
}

export interface CalculatedQiblaResult {
  bearingDegrees: number;
  distanceKm: number;
  directionHintId: string;
  directionHintAr: string;
}

export interface SolarPositionResult {
  azimuthDegrees: number;
  exactAzimuthDegrees: number;
  altitudeDegrees: number;
  isDaylight: boolean;
  cardinalId: string;
  cardinalAr: string;
}

/**
 * Normalizes any angle in degrees into [0, 360).
 */
export function normalizeDegrees(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  return ((deg % 360) + 360) % 360;
}

/**
 * Returns the shortest signed angular difference from `currentDeg` to `targetDeg` in (-180, 180].
 * Positive values indicate turning clockwise (right); negative values indicate turning counter-clockwise (left).
 */
export function shortestSignedAngleDiff(targetDeg: number, currentDeg: number): number {
  const diff = normalizeDegrees(targetDeg - currentDeg);
  return diff > 180 ? diff - 360 : diff;
}

/**
 * Calculates Julian Day Number for a given Gregorian date.
 */
export function getJulianDay(year: number, month: number, day: number): number {
  let y = year;
  let m = month;
  if (m <= 2) {
    y -= 1;
    m += 12;
  }
  const a = Math.floor(y / 100);
  const b = 2 - a + Math.floor(a / 4);
  return (
    Math.floor(365.25 * (y + 4716)) +
    Math.floor(30.6001 * (m + 1)) +
    day +
    b -
    1524.5
  );
}

/**
 * Derives solar coordinates (declination & equation of time in minutes) via Meeus algorithm.
 */
export function getSunCoordinates(jd: number): {
  declination: number;
  equationOfTime: number;
} {
  const d = jd - 2451545.0;
  const g = (357.529 + 0.98560028 * d) % 360;
  const q = (280.459 + 0.98564736 * d) % 360;
  const l =
    (q +
      1.915 * Math.sin(g * D2R) +
      0.02 * Math.sin(2 * g * D2R)) %
    360;
  const e = 23.439 - 0.00000036 * d;

  const sinL = Math.sin(l * D2R);
  const cosL = Math.cos(l * D2R);
  const sinE = Math.sin(e * D2R);
  const cosE = Math.cos(e * D2R);

  let ra = Math.atan2(cosE * sinL, cosL) * R2D;
  ra = ((ra % 360) + 360) % 360;

  const declination = Math.asin(sinE * sinL) * R2D;
  const equationOfTime = 4 * (((q - ra + 540) % 360) - 180);

  return { declination, equationOfTime };
}

/**
 * Computes Hour Angle (H) in hours for a given solar altitude angle.
 */
export function getHourAngle(
  altitudeDegrees: number,
  latitudeDegrees: number,
  declinationDegrees: number
): number {
  const cosH =
    (Math.sin(altitudeDegrees * D2R) -
      Math.sin(latitudeDegrees * D2R) * Math.sin(declinationDegrees * D2R)) /
    (Math.cos(latitudeDegrees * D2R) * Math.cos(declinationDegrees * D2R));

  if (cosH > 1) return 0;
  if (cosH < -1) return 12;
  return (Math.acos(cosH) * R2D) / 15;
}

/**
 * Computes official Kemenag RI prayer times for any coordinate and date.
 * - Subuh: -20°
 * - Isya: -18°
 * - Ashar: Shafi'i shadow ratio 1
 * - Maghrib: -1° (including atmospheric refraction)
 * - Ihtiyat: +2 minutes added to obligatory prayers (Kemenag standard)
 */
export function calculateAstronomicalPrayerTimes(
  date: Date,
  coords: PrayerCoordinates = TIBYAN_DEFAULT_COORDINATES
): AstronomicalPrayerTimesResult {
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;
  const lat = coords.latitude;
  const lng = coords.longitude;
  const elev = coords.elevation ?? 27;

  // Infer Indonesian timezone offset if not provided:
  // < 110° E = UTC+7 (WIB), 110°–125° E = UTC+8 (WITA), > 125° E = UTC+9 (WIT)
  const tz =
    coords.timezoneOffset !== undefined
      ? coords.timezoneOffset
      : lng < 110
        ? 7
        : lng < 125
          ? 8
          : 9;

  const jd = getJulianDay(
    safeDate.getFullYear(),
    safeDate.getMonth() + 1,
    safeDate.getDate()
  );
  const { declination, equationOfTime } = getSunCoordinates(jd);

  // Solar noon transit in hours
  const solarNoonHours = 12 + tz - lng / 15 - equationOfTime / 60;
  const solarNoonMinutes = Math.round(solarNoonHours * 60);

  // Solar altitudes per Kemenag RI standard
  const subuhHourAngle = getHourAngle(-20, lat, declination);
  const sunriseHourAngle = getHourAngle(-0.8333 - 0.0347 * Math.sqrt(Math.max(0, elev)), lat, declination);
  const dhuhaHourAngle = getHourAngle(4.5, lat, declination);

  // Ashar: Shafi'i shadow factor = 1
  const asharAltitude =
    Math.atan(1 / (1 + Math.tan(Math.abs(lat - declination) * D2R))) * R2D;
  const asharHourAngle = getHourAngle(asharAltitude, lat, declination);

  const sunsetHourAngle = getHourAngle(-0.8333 - 0.0347 * Math.sqrt(Math.max(0, elev)), lat, declination);
  const isyaHourAngle = getHourAngle(-18, lat, declination);

  // 2-minute ihtiyat (Kemenag RI safety buffer)
  const IHTIYAT_MINUTES = 2;

  const subuhRaw = Math.round((solarNoonHours - subuhHourAngle) * 60) + IHTIYAT_MINUTES;
  const syuruqRaw = Math.round((solarNoonHours - sunriseHourAngle) * 60);
  const dhuhaRaw = Math.round((solarNoonHours - dhuhaHourAngle) * 60);
  const dzuhurRaw = Math.round(solarNoonHours * 60) + IHTIYAT_MINUTES;
  const asharRaw = Math.round((solarNoonHours + asharHourAngle) * 60) + IHTIYAT_MINUTES;
  const maghribRaw = Math.round((solarNoonHours + sunsetHourAngle) * 60) + IHTIYAT_MINUTES;
  const isyaRaw = Math.round((solarNoonHours + isyaHourAngle) * 60) + IHTIYAT_MINUTES;

  const normalize = (m: number) => ((m % 1440) + 1440) % 1440;

  const subuhMinutes = normalize(subuhRaw);
  const syuruqMinutes = normalize(syuruqRaw);
  const dhuhaMinutes = normalize(dhuhaRaw);
  const dzuhurMinutes = normalize(dzuhurRaw);
  const asharMinutes = normalize(asharRaw);
  const maghribMinutes = normalize(maghribRaw);
  const isyaMinutes = normalize(isyaRaw);

  const imsakMinutes = normalize(subuhMinutes - 10);
  const tahajudMinutes = 180; // 03:00 local time standard for Qiyamul Lail

  return {
    tahajudMinutes,
    imsakMinutes,
    subuhMinutes,
    syuruqMinutes,
    dhuhaMinutes,
    dzuhurMinutes,
    asharMinutes,
    maghribMinutes,
    isyaMinutes,
    solarNoonMinutes,
    equationOfTimeMinutes: equationOfTime,
    sunDeclinationDegrees: declination,
  };
}

/**
 * Calculates Great-Circle Qibla direction (bearing in degrees) and distance to Kaaba.
 */
export function calculateQibla(
  latitude: number,
  longitude: number
): CalculatedQiblaResult {
  const latK = KAABA_COORDINATES.latitude;
  const lngK = KAABA_COORDINATES.longitude;

  const dLng = (lngK - longitude) * D2R;
  const y = Math.sin(dLng);
  const x =
    Math.cos(latitude * D2R) * Math.tan(latK * D2R) -
    Math.sin(latitude * D2R) * Math.cos(dLng);

  const q = Math.atan2(y, x) * R2D;
  const bearingDegrees = Math.round(((q % 360) + 360) % 360);

  // Haversine distance in km
  const dLat = (latK - latitude) * D2R;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(latitude * D2R) *
      Math.cos(latK * D2R) *
      Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const distanceKm = Math.round(6371 * c);

  const { hintId, hintAr } = getCardinalDirectionHint(bearingDegrees);

  return {
    bearingDegrees,
    distanceKm,
    directionHintId: `Arah Kiblat ${bearingDegrees}° ${hintId}`,
    directionHintAr: `اتجاه القبلة ${bearingDegrees}° ${hintAr}`,
  };
}

const COMPASS_SECTORS_16: readonly { hintId: string; hintAr: string }[] = [
  { hintId: 'Utara', hintAr: 'شمال' },                 // 0: 348.75 - 11.25
  { hintId: 'UTL', hintAr: 'شمال شرق' },                // 1: 11.25 - 33.75
  { hintId: 'Timur Laut', hintAr: 'شمال شرق' },         // 2: 33.75 - 56.25
  { hintId: 'TTL', hintAr: 'شمال شرق' },                // 3: 56.25 - 78.75
  { hintId: 'Timur', hintAr: 'شرق' },                   // 4: 78.75 - 101.25
  { hintId: 'TTg', hintAr: 'جنوب شرق' },                // 5: 101.25 - 123.75
  { hintId: 'Tenggara', hintAr: 'جنوب شرق' },           // 6: 123.75 - 146.25
  { hintId: 'STg', hintAr: 'جنوب شرق' },                // 7: 146.25 - 168.75
  { hintId: 'Selatan', hintAr: 'جنوب' },                // 8: 168.75 - 191.25
  { hintId: 'SBD', hintAr: 'جنوب غرب' },                // 9: 191.25 - 213.75
  { hintId: 'Barat Daya', hintAr: 'جنوب غرب' },         // 10: 213.75 - 236.25
  { hintId: 'BBD', hintAr: 'جنوب غرب' },                // 11: 236.25 - 258.75
  { hintId: 'Barat', hintAr: 'غرب' },                   // 12: 258.75 - 281.25
  { hintId: 'BBL', hintAr: 'شمال غرب' },                // 13: 281.25 - 303.75
  { hintId: 'Barat Laut', hintAr: 'شمال غرب' },         // 14: 303.75 - 326.25
  { hintId: 'Utara Barat Laut', hintAr: 'شمال غرب' },   // 15: 326.25 - 348.75
];

/**
 * Maps bearing degrees across the full 16-wind compass rose (0°–359°) to Indonesian & Arabic labels.
 */
export function getCardinalDirectionHint(bearing: number): {
  hintId: string;
  hintAr: string;
} {
  const norm = normalizeDegrees(bearing);
  const sectorIndex = Math.floor(((norm + 11.25) % 360) / 22.5) % 16;
  return COMPASS_SECTORS_16[sectorIndex];
}

/**
 * Computes live astronomical Solar Azimuth (clockwise from True North) and Altitude
 * using Jean Meeus solar coordinates so users can also locate Qibla relative to the Sun.
 */
export function calculateSolarPosition(
  date: Date = new Date(),
  coords: PrayerCoordinates = TIBYAN_DEFAULT_COORDINATES
): SolarPositionResult {
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;
  const lat = coords.latitude;
  const lng = coords.longitude;
  const tz =
    coords.timezoneOffset !== undefined
      ? coords.timezoneOffset
      : lng < 110
        ? 7
        : lng < 125
          ? 8
          : 9;

  const localHours =
    safeDate.getHours() + safeDate.getMinutes() / 60 + safeDate.getSeconds() / 3600;
  const jdMidnight = getJulianDay(
    safeDate.getFullYear(),
    safeDate.getMonth() + 1,
    safeDate.getDate()
  );
  const jdInstant = jdMidnight + (localHours - tz) / 24;
  const { declination, equationOfTime } = getSunCoordinates(jdInstant);

  // True Solar Noon & Hour Angle (H < 0 morning/East, H > 0 afternoon/West)
  const solarNoonHours = 12 + tz - lng / 15 - equationOfTime / 60;
  const hourAngleDeg = (localHours - solarNoonHours) * 15;

  const latRad = lat * D2R;
  const decRad = declination * D2R;
  const haRad = hourAngleDeg * D2R;

  const sinAlt = Math.max(
    -1,
    Math.min(
      1,
      Math.sin(latRad) * Math.sin(decRad) +
        Math.cos(latRad) * Math.cos(decRad) * Math.cos(haRad)
    )
  );
  const altitudeDegrees = Math.asin(sinAlt) * R2D;

  // Azimuth measured clockwise from True North (0=N, 90=E, 180=S, 270=W)
  const azY = -Math.cos(decRad) * Math.sin(haRad);
  const azX =
    Math.cos(latRad) * Math.sin(decRad) -
    Math.sin(latRad) * Math.cos(decRad) * Math.cos(haRad);
  const exactAzimuthDegrees = normalizeDegrees(Math.atan2(azY, azX) * R2D);
  const azimuthDegrees = Math.round(exactAzimuthDegrees) % 360;
  const { hintId, hintAr } = getCardinalDirectionHint(azimuthDegrees);

  return {
    azimuthDegrees,
    exactAzimuthDegrees,
    altitudeDegrees: Math.round(altitudeDegrees * 10) / 10,
    isDaylight: altitudeDegrees > 0,
    cardinalId: hintId,
    cardinalAr: hintAr,
  };
}
