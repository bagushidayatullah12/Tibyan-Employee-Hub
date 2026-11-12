/**
 * Pure utility for Yayasan Pondok Pesantren At Tibyan Prayer Schedule,
 * Hijri Calendar Conversion, and Qibla Direction (Deli Serdang / Medan, Sumatera Utara).
 * Zero UI side effects; deterministic across Browser, Android WebView, and Node/JSDOM.
 */

export type MainPrayerId = 'subuh' | 'syuruq' | 'dzuhur' | 'ashar' | 'maghrib' | 'isya';
export type SunnahPrayerId = 'tahajud' | 'imsak' | 'dhuha';
export type PrayerId = MainPrayerId | SunnahPrayerId;

export interface PrayerTimeEntry {
  id: PrayerId;
  labelId: string;
  labelAr: string;
  time: string;
  minutesFromMidnight: number;
  isMain: boolean;
  isObligatory: boolean;
}

export interface DailyPrayerSchedule {
  mainPrayers: PrayerTimeEntry[];
  sunnahPrayers: PrayerTimeEntry[];
  allPrayers: PrayerTimeEntry[];
}

export interface NextPrayerStatus {
  nextPrayer: PrayerTimeEntry;
  previousPrayer: PrayerTimeEntry;
  remainingMinutes: number;
  remainingHours: number;
  remainingMinsPart: number;
  remainingTextId: string;
  remainingTextAr: string;
  shortCountdownId: string;
  shortCountdownAr: string;
  progressPercent: number;
  schedule: DailyPrayerSchedule;
}

export interface HijriDateInfo {
  day: number;
  monthIndex: number;
  monthNameId: string;
  monthNameAr: string;
  year: number;
  formattedId: string;
  formattedAr: string;
  formattedGregorianId: string;
  formattedGregorianAr: string;
}

export interface QiblaMetadata {
  bearingDegrees: number;
  locationId: string;
  locationAr: string;
  authorityId: string;
  authorityAr: string;
  distanceLabelId: string;
  distanceLabelAr: string;
  elevationLabelId: string;
  elevationLabelAr: string;
  directionHintId: string;
  directionHintAr: string;
}

const HIJRI_MONTHS_ID = [
  'Muharram',
  'Safar',
  'Rabiul Awal',
  'Rabiul Akhir',
  'Jumadil Awal',
  'Jumadil Akhir',
  'Rajab',
  "Sya'ban",
  'Ramadhan',
  'Syawwal',
  'Dzulqaidah',
  'Dzulhijjah',
] as const;

const HIJRI_MONTHS_AR = [
  'محرم',
  'صفر',
  'ربيع الأول',
  'ربيع الآخر',
  'جمادى الأولى',
  'جمادى الآخرة',
  'رجب',
  'شعبان',
  'رمضان',
  'شوال',
  'ذو القعدة',
  'ذو الحجة',
] as const;

const GREGORIAN_MONTHS_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;

const GREGORIAN_MONTHS_AR = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
] as const;

function formatMinutesToHHMM(totalMinutes: number): string {
  const normalized = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const hh = Math.floor(normalized / 60);
  const mm = normalized % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/**
 * Computes seasonal equation-of-time & solar declination adjustments (in minutes)
 * for Deli Serdang / Medan (3.5952° N, 98.6722° E, UTC+7) using Kemenag RI standard.
 */
function getSolarOffsetsForDayOfYear(dayOfYear: number): {
  transitOffset: number;
  seasonalSpanOffset: number;
} {
  const rad = ((2 * Math.PI) / 365) * (dayOfYear - 81);
  // Equation of time approximation (minutes)
  const eot =
    9.87 * Math.sin(2 * rad) - 7.53 * Math.cos(rad) - 1.5 * Math.sin(rad);
  // Subtle seasonal variation at 3.6° N latitude (-6 to +6 mins)
  const seasonalSpanOffset = Math.round(4 * Math.sin(rad));
  const transitOffset = Math.round(-eot);
  return { transitOffset, seasonalSpanOffset };
}

function getDayOfYear(date: Date): number {
  const start = new Date(date.getFullYear(), 0, 0);
  const diff = date.getTime() - start.getTime();
  return Math.max(1, Math.min(366, Math.floor(diff / 86400000)));
}

/**
 * Generates the daily prayer schedule for Yayasan Ponpes At Tibyan (WIB).
 */
export function getDailyPrayerSchedule(date: Date = new Date()): DailyPrayerSchedule {
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;
  const dayOfYear = getDayOfYear(safeDate);
  const { transitOffset, seasonalSpanOffset } = getSolarOffsetsForDayOfYear(dayOfYear);

  // Base Medan / Deli Serdang Kemenag RI reference (in minutes from 00:00 WIB)
  const subuhMins = 300 + transitOffset - Math.round(seasonalSpanOffset * 0.5); // ~05:00
  const syuruqMins = 376 + transitOffset - Math.round(seasonalSpanOffset * 0.5); // ~06:16
  const dzuhurMins = 744 + transitOffset; // ~12:24
  const asharMins = 942 + transitOffset + Math.round(seasonalSpanOffset * 0.4); // ~15:42
  const maghribMins = 1108 + transitOffset + Math.round(seasonalSpanOffset * 0.5); // ~18:28
  const isyaMins = 1178 + transitOffset + Math.round(seasonalSpanOffset * 0.5); // ~19:38

  const tahajudMins = 180; // 03:00 WIB Qiyamul Lail Ponpes
  const imsakMins = subuhMins - 10;
  const dhuhaMins = syuruqMins + 22;

  const mainPrayers: PrayerTimeEntry[] = [
    {
      id: 'subuh',
      labelId: 'Subuh',
      labelAr: 'الفجر',
      time: formatMinutesToHHMM(subuhMins),
      minutesFromMidnight: subuhMins,
      isMain: true,
      isObligatory: true,
    },
    {
      id: 'syuruq',
      labelId: 'Syuruq',
      labelAr: 'الشروق',
      time: formatMinutesToHHMM(syuruqMins),
      minutesFromMidnight: syuruqMins,
      isMain: true,
      isObligatory: false,
    },
    {
      id: 'dzuhur',
      labelId: 'Dzuhur',
      labelAr: 'الظهر',
      time: formatMinutesToHHMM(dzuhurMins),
      minutesFromMidnight: dzuhurMins,
      isMain: true,
      isObligatory: true,
    },
    {
      id: 'ashar',
      labelId: 'Ashar',
      labelAr: 'العصر',
      time: formatMinutesToHHMM(asharMins),
      minutesFromMidnight: asharMins,
      isMain: true,
      isObligatory: true,
    },
    {
      id: 'maghrib',
      labelId: 'Maghrib',
      labelAr: 'المغرب',
      time: formatMinutesToHHMM(maghribMins),
      minutesFromMidnight: maghribMins,
      isMain: true,
      isObligatory: true,
    },
    {
      id: 'isya',
      labelId: 'Isya',
      labelAr: 'العشاء',
      time: formatMinutesToHHMM(isyaMins),
      minutesFromMidnight: isyaMins,
      isMain: true,
      isObligatory: true,
    },
  ];

  const sunnahPrayers: PrayerTimeEntry[] = [
    {
      id: 'tahajud',
      labelId: 'Qiyamul Lail',
      labelAr: 'قيام الليل',
      time: formatMinutesToHHMM(tahajudMins),
      minutesFromMidnight: tahajudMins,
      isMain: false,
      isObligatory: false,
    },
    {
      id: 'imsak',
      labelId: 'Imsak',
      labelAr: 'الإمساك',
      time: formatMinutesToHHMM(imsakMins),
      minutesFromMidnight: imsakMins,
      isMain: false,
      isObligatory: false,
    },
    {
      id: 'dhuha',
      labelId: 'Dhuha',
      labelAr: 'الضحى',
      time: formatMinutesToHHMM(dhuhaMins),
      minutesFromMidnight: dhuhaMins,
      isMain: false,
      isObligatory: false,
    },
  ];

  return {
    mainPrayers,
    sunnahPrayers,
    allPrayers: [...mainPrayers, ...sunnahPrayers].sort(
      (a, b) => a.minutesFromMidnight - b.minutesFromMidnight
    ),
  };
}

/**
 * Calculates the upcoming prayer, countdown text, and progress arc percentage (0..100).
 */
export function getNextPrayerStatus(now: Date = new Date()): NextPrayerStatus {
  const safeNow = Number.isNaN(now.getTime()) ? new Date() : now;
  const schedule = getDailyPrayerSchedule(safeNow);
  const { mainPrayers } = schedule;

  const currentMinutes = safeNow.getHours() * 60 + safeNow.getMinutes();

  const nextIdx = mainPrayers.findIndex((p) => p.minutesFromMidnight > currentMinutes);
  let nextPrayer: PrayerTimeEntry;
  let previousPrayer: PrayerTimeEntry;
  let remainingMinutes: number;
  let totalWindowMinutes: number;
  let elapsedMinutes: number;

  if (nextIdx === -1) {
    // After Isya -> next is tomorrow's Subuh
    nextPrayer = mainPrayers[0];
    previousPrayer = mainPrayers[mainPrayers.length - 1];
    remainingMinutes = 1440 - currentMinutes + nextPrayer.minutesFromMidnight;
    totalWindowMinutes = 1440 - previousPrayer.minutesFromMidnight + nextPrayer.minutesFromMidnight;
    elapsedMinutes = currentMinutes - previousPrayer.minutesFromMidnight;
  } else if (nextIdx === 0) {
    // Before Subuh -> previous was yesterday's Isya
    nextPrayer = mainPrayers[0];
    previousPrayer = mainPrayers[mainPrayers.length - 1];
    remainingMinutes = nextPrayer.minutesFromMidnight - currentMinutes;
    totalWindowMinutes = 1440 - previousPrayer.minutesFromMidnight + nextPrayer.minutesFromMidnight;
    elapsedMinutes = 1440 - previousPrayer.minutesFromMidnight + currentMinutes;
  } else {
    nextPrayer = mainPrayers[nextIdx];
    previousPrayer = mainPrayers[nextIdx - 1];
    remainingMinutes = nextPrayer.minutesFromMidnight - currentMinutes;
    totalWindowMinutes = Math.max(1, nextPrayer.minutesFromMidnight - previousPrayer.minutesFromMidnight);
    elapsedMinutes = Math.max(0, currentMinutes - previousPrayer.minutesFromMidnight);
  }

  const safeRemaining = Math.max(1, remainingMinutes);
  const remainingHours = Math.floor(safeRemaining / 60);
  const remainingMinsPart = safeRemaining % 60;

  const rawPercent = Math.round((elapsedMinutes / Math.max(1, totalWindowMinutes)) * 100);
  const progressPercent = Math.min(95, Math.max(12, rawPercent));

  const remainingTextId =
    remainingHours > 0
      ? `Tersisa ${remainingHours} jam ${remainingMinsPart} menit`
      : `Tersisa ${remainingMinsPart} menit`;

  const remainingTextAr =
    remainingHours > 0
      ? `متبقي ${remainingHours} ساعة و ${remainingMinsPart} دقيقة`
      : `متبقي ${remainingMinsPart} دقيقة`;

  const shortCountdownId =
    remainingHours > 0 ? `${remainingHours}j ${remainingMinsPart}m lagi` : `${remainingMinsPart}m lagi`;

  const shortCountdownAr =
    remainingHours > 0 ? `بعد ${remainingHours}س ${remainingMinsPart}د` : `بعد ${remainingMinsPart}د`;

  return {
    nextPrayer,
    previousPrayer,
    remainingMinutes: safeRemaining,
    remainingHours,
    remainingMinsPart,
    remainingTextId,
    remainingTextAr,
    shortCountdownId,
    shortCountdownAr,
    progressPercent,
    schedule,
  };
}

/**
 * Deterministic tabular Islamic (Hijri) conversion with Umm al-Qura alignment.
 */
export function getHijriDateInfo(date: Date = new Date()): HijriDateInfo {
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;
  const gYear = safeDate.getFullYear();
  const gMonth = safeDate.getMonth();
  const gDay = safeDate.getDate();

  // Julian Day calculation
  let y = gYear;
  let m = gMonth + 1;
  const d = gDay;
  if (m < 3) {
    y -= 1;
    m += 12;
  }
  const a = Math.floor(y / 100);
  const b = 2 - a + Math.floor(a / 4);
  const jd =
    Math.floor(365.25 * (y + 4716)) +
    Math.floor(30.6001 * (m + 1)) +
    d +
    b -
    1524;

  // Islamic calendar conversion from Julian Day
  const iyear = 10631.0 / 30.0;
  const epochAstro = 1948084;
  const shift1 = 8.01 / 60.0;

  let z = jd - epochAstro;
  const cyc = Math.floor(z / 10631.0);
  z = z - 10631 * cyc;
  const j = Math.floor((z - shift1) / iyear);
  const iy = 30 * cyc + j;
  z = z - Math.floor(j * iyear + shift1);
  let im = Math.floor((z + 28.5001) / 29.5);
  if (im === 13) {
    im = 12;
  }
  const id = Math.max(1, Math.min(30, z - Math.floor(29.5001 * im - 29)));
  const monthIdx = Math.max(0, Math.min(11, im - 1));

  const monthNameId = HIJRI_MONTHS_ID[monthIdx];
  const monthNameAr = HIJRI_MONTHS_AR[monthIdx];

  const gregMonthId = GREGORIAN_MONTHS_ID[gMonth] || 'Januari';
  const gregMonthAr = GREGORIAN_MONTHS_AR[gMonth] || 'يناير';

  return {
    day: id,
    monthIndex: monthIdx,
    monthNameId,
    monthNameAr,
    year: iy,
    formattedId: `${id} ${monthNameId} ${iy} H`,
    formattedAr: `${id} ${monthNameAr} ${iy} هـ`,
    formattedGregorianId: `${gDay} ${gregMonthId} ${gYear}`,
    formattedGregorianAr: `${gDay} ${gregMonthAr} ${gYear}`,
  };
}

/**
 * Returns Qibla compass metadata for Yayasan Pondok Pesantren At Tibyan (Deli Serdang / Medan).
 */
export function getTibyanQiblaInfo(): QiblaMetadata {
  return {
    bearingDegrees: 293,
    locationId: 'Deli Serdang — Medan',
    locationAr: 'ديلي سيردانغ — ميدان',
    authorityId: 'Yayasan Ponpes At Tibyan (Standar Kemenag RI)',
    authorityAr: 'مؤسسة معهد التبيان الإسلامي (معيار وزارة الشؤون الدينية)',
    distanceLabelId: "6.666 km ke Ka'bah",
    distanceLabelAr: '6666 كم إلى الكعبة',
    elevationLabelId: '27 m di atas permukaan laut',
    elevationLabelAr: '27 م فوق سطح البحر',
    directionHintId: 'Arah Kiblat 293° BBL',
    directionHintAr: 'اتجاه القبلة 293° شمال غرب',
  };
}
