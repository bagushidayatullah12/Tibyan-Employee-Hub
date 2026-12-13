import {
  calculateAstronomicalPrayerTimes,
  calculateQibla,
  calculateSolarPosition,
  getCardinalDirectionHint,
  normalizeDegrees,
  shortestSignedAngleDiff,
  TIBYAN_DEFAULT_COORDINATES,
  type PrayerCoordinates,
} from './prayerAstronomy';

export {
  calculateSolarPosition,
  getCardinalDirectionHint,
  normalizeDegrees,
  shortestSignedAngleDiff,
};
export type { PrayerCoordinates, SolarPositionResult } from './prayerAstronomy';

export type MainPrayerId = 'subuh' | 'syuruq' | 'dzuhur' | 'ashar' | 'maghrib' | 'isya';
export type SunnahPrayerId = 'tahajud' | 'imsak' | 'dhuha';
export type PrayerId = MainPrayerId | SunnahPrayerId;

export type SolarPrayerPhaseId =
  | 'tengah_malam'
  | 'menjelang_subuh'
  | 'subuh'
  | 'syuruq'
  | 'dhuha'
  | 'menjelang_siang'
  | 'dzuhur'
  | 'menjelang_ashar'
  | 'ashar'
  | 'sore'
  | 'menjelang_maghrib'
  | 'isya';

export interface PrayerTimeVisualTheme {
  phaseId: SolarPrayerPhaseId;
  phaseLabelId: string;
  phaseLabelAr: string;
  isApproachingPrayer: boolean;
  heroBgLight: string;
  heroBgDark: string;
  heroInkAccent: string;
  prayerBannerBg: string;
  prayerBannerHoverBg: string;
  prayerBannerBorder: string;
  prayerAccentColor: string;
  prayerEmblemBg: string;
  prayerEmblemFg: string;
  modalHeaderWashLight: string;
  modalHeaderWashDark: string;
  statusBarHexLight: string;
  statusBarHexDark: string;
  sidebarBgLight: string;
  sidebarBgDark: string;
  sidebarGlowLight: string;
  sidebarGlowDark: string;
  sidebarActiveBgLight: string;
  sidebarActiveBgDark: string;
  sidebarActiveBorderLight: string;
  sidebarActiveBorderDark: string;
  sidebarHoverBgLight: string;
  sidebarHoverBgDark: string;
  sidebarHoverBorderLight: string;
  sidebarHoverBorderDark: string;
  sidebarIndicatorLight: string;
  sidebarIndicatorDark: string;
  sidebarAccentColorLight: string;
  sidebarAccentColorDark: string;
  sidebarAccentSoftLight: string;
  sidebarAccentSoftDark: string;
  sidebarWatermarkHexLight: string;
  sidebarWatermarkHexDark: string;
}

export interface SolarPrayerPhaseMeta {
  id: SolarPrayerPhaseId;
  labelId: string;
  labelAr: string;
  nominalTimeStr: string;
  description: string;
}

export const ALL_SOLAR_PRAYER_PHASES: readonly SolarPrayerPhaseMeta[] = [
  { id: 'tengah_malam', labelId: 'Tengah Malam', labelAr: 'قيام الليل', nominalTimeStr: '02:00 WIB', description: 'Qiyamul Lail & Keheningan Malam' },
  { id: 'menjelang_subuh', labelId: 'Menjelang Subuh', labelAr: 'قبيل الفجر', nominalTimeStr: '04:30 WIB', description: 'Imsak & Menjelang Fajar Shadiq' },
  { id: 'subuh', labelId: 'Waktu Subuh', labelAr: 'وقت الفجر', nominalTimeStr: '05:15 WIB', description: 'Sholat Subuh & Ketenangan Fajar' },
  { id: 'syuruq', labelId: 'Waktu Syuruq', labelAr: 'وقت الشروق', nominalTimeStr: '06:15 WIB', description: 'Matahari Terbit Keemasan' },
  { id: 'dhuha', labelId: 'Waktu Dhuha', labelAr: 'وقت الضحى', nominalTimeStr: '08:30 WIB', description: 'Dhuha Pagi & Kesegaran Kerja' },
  { id: 'menjelang_siang', labelId: 'Menjelang Siang', labelAr: 'قبيل الظهر', nominalTimeStr: '11:00 WIB', description: 'Kecerahan Menjelang Siang' },
  { id: 'dzuhur', labelId: 'Waktu Dzuhur', labelAr: 'وقت الظهر', nominalTimeStr: '12:30 WIB', description: 'Matahari di Puncak & Sholat Dzuhur' },
  { id: 'menjelang_ashar', labelId: 'Menjelang Ashar', labelAr: 'قبيل العصر', nominalTimeStr: '15:15 WIB', description: 'Ketenangan Menjelang Ashar' },
  { id: 'ashar', labelId: 'Waktu Ashar', labelAr: 'وقت العصر', nominalTimeStr: '15:45 WIB', description: 'Sholat Ashar & Cahaya Sore Hangat' },
  { id: 'sore', labelId: 'Waktu Sore', labelAr: 'وقت المساء', nominalTimeStr: '17:00 WIB', description: 'Suasana Teduh Senja Hari' },
  { id: 'menjelang_maghrib', labelId: 'Menjelang Maghrib', labelAr: 'قبيل المغرب', nominalTimeStr: '18:00 WIB', description: 'Kala Lembayung Senja & Maghrib' },
  { id: 'isya', labelId: 'Malam & Isya', labelAr: 'وقت العشاء', nominalTimeStr: '20:30 WIB', description: 'Malam Hari & Sholat Isya' },
] as const;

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
  remainingSeconds: number;
  countdownHours: number;
  countdownMinutes: number;
  countdownSeconds: number;
  countdownFormatted: string; // e.g. "07 | 55 | 30"
  remainingTextId: string;
  remainingTextAr: string;
  shortCountdownId: string;
  shortCountdownAr: string;
  progressPercent: number;
  schedule: DailyPrayerSchedule;
  visualTheme: PrayerTimeVisualTheme;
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
 * Generates the daily prayer schedule for Yayasan Ponpes At Tibyan or custom location (Kemenag RI standard).
 */
export function getDailyPrayerSchedule(
  date: Date = new Date(),
  coords?: PrayerCoordinates
): DailyPrayerSchedule {
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;

  // If custom coordinates outside default At Tibyan are supplied, compute using astronomical engine
  if (
    coords &&
    (Math.abs(coords.latitude - TIBYAN_DEFAULT_COORDINATES.latitude) > 0.001 ||
      Math.abs(coords.longitude - TIBYAN_DEFAULT_COORDINATES.longitude) > 0.001)
  ) {
    const astro = calculateAstronomicalPrayerTimes(safeDate, coords);
    const subuhMins = astro.subuhMinutes;
    const syuruqMins = astro.syuruqMinutes;
    const dzuhurMins = astro.dzuhurMinutes;
    const asharMins = astro.asharMinutes;
    const maghribMins = astro.maghribMinutes;
    const isyaMins = astro.isyaMinutes;
    const tahajudMins = astro.tahajudMinutes;
    const imsakMins = astro.imsakMinutes;
    const dhuhaMins = astro.dhuhaMinutes;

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
        labelId: 'Tahajud',
        labelAr: 'التهجد',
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

type DiscretePhaseThemeBase = Omit<
  PrayerTimeVisualTheme,
  | 'sidebarBgLight'
  | 'sidebarBgDark'
  | 'sidebarGlowLight'
  | 'sidebarGlowDark'
  | 'sidebarActiveBgLight'
  | 'sidebarActiveBgDark'
  | 'sidebarActiveBorderLight'
  | 'sidebarActiveBorderDark'
  | 'sidebarHoverBgLight'
  | 'sidebarHoverBgDark'
  | 'sidebarHoverBorderLight'
  | 'sidebarHoverBorderDark'
  | 'sidebarIndicatorLight'
  | 'sidebarIndicatorDark'
  | 'sidebarAccentColorLight'
  | 'sidebarAccentColorDark'
  | 'sidebarAccentSoftLight'
  | 'sidebarAccentSoftDark'
  | 'sidebarWatermarkHexLight'
  | 'sidebarWatermarkHexDark'
>;

/**
 * Computes the active atmospheric solar & prayer time visual theme across 12 distinct phases.
 * Deterministic, continuous 24-hour coverage with zero gaps.
 */
function getDiscretePhaseTheme(now: Date, coords?: PrayerCoordinates): DiscretePhaseThemeBase {
  const safeNow = Number.isNaN(now.getTime()) ? new Date() : now;
  const schedule = getDailyPrayerSchedule(safeNow, coords);

  const subuhMins = schedule.mainPrayers.find((p) => p.id === 'subuh')?.minutesFromMidnight ?? 300;
  const syuruqMins = schedule.mainPrayers.find((p) => p.id === 'syuruq')?.minutesFromMidnight ?? (subuhMins + 76);
  const dhuhaMins = schedule.sunnahPrayers.find((p) => p.id === 'dhuha')?.minutesFromMidnight ?? (syuruqMins + 22);
  const dzuhurMins = schedule.mainPrayers.find((p) => p.id === 'dzuhur')?.minutesFromMidnight ?? 744;
  const asharMins = schedule.mainPrayers.find((p) => p.id === 'ashar')?.minutesFromMidnight ?? 942;
  const maghribMins = schedule.mainPrayers.find((p) => p.id === 'maghrib')?.minutesFromMidnight ?? 1108;
  const isyaMins = schedule.mainPrayers.find((p) => p.id === 'isya')?.minutesFromMidnight ?? 1178;

  const currentMinutes = safeNow.getHours() * 60 + safeNow.getMinutes();

  // 1. Tengah Malam (00:00 to Subuh - 20m)
  if (currentMinutes < subuhMins - 20) {
    return {
      phaseId: 'tengah_malam',
      phaseLabelId: 'Tengah Malam',
      phaseLabelAr: 'قيام الليل',
      isApproachingPrayer: false,
      heroBgLight: 'linear-gradient(165deg, #0F2537 0%, #0A1929 48%, #06101B 100%)',
      heroBgDark: 'linear-gradient(165deg, #0A1929 0%, #06101B 48%, #03080E 100%)',
      heroInkAccent: '#0A1929',
      prayerBannerBg: 'rgba(56, 189, 248, 0.18)',
      prayerBannerHoverBg: 'rgba(56, 189, 248, 0.28)',
      prayerBannerBorder: 'rgba(125, 211, 252, 0.38)',
      prayerAccentColor: '#7DD3FC',
      prayerEmblemBg: '#FFFFFF',
      prayerEmblemFg: '#0A1929',
      modalHeaderWashLight: 'linear-gradient(180deg, rgba(56, 189, 248, 0.25) 0%, rgba(125, 211, 252, 0.12) 35%, var(--nx-canvas) 70%)',
      modalHeaderWashDark: 'linear-gradient(180deg, rgba(56, 189, 248, 0.20) 0%, rgba(14, 165, 233, 0.10) 35%, var(--nx-canvas) 70%)',
      statusBarHexLight: '#0F2537',
      statusBarHexDark: '#0A1929',
    };
  }

  // 2. Menjelang Subuh (Subuh - 20m to Subuh)
  if (currentMinutes < subuhMins) {
    return {
      phaseId: 'menjelang_subuh',
      phaseLabelId: 'Menjelang Subuh',
      phaseLabelAr: 'قبيل الفجر',
      isApproachingPrayer: true,
      heroBgLight: 'linear-gradient(165deg, #1E2952 0%, #162040 48%, #0E152B 100%)',
      heroBgDark: 'linear-gradient(165deg, #162040 0%, #0E152B 48%, #080C19 100%)',
      heroInkAccent: '#162040',
      prayerBannerBg: 'rgba(129, 140, 248, 0.22)',
      prayerBannerHoverBg: 'rgba(129, 140, 248, 0.32)',
      prayerBannerBorder: 'rgba(165, 180, 252, 0.42)',
      prayerAccentColor: '#A5B4FC',
      prayerEmblemBg: '#FFFFFF',
      prayerEmblemFg: '#162040',
      modalHeaderWashLight: 'linear-gradient(180deg, rgba(129, 140, 248, 0.25) 0%, rgba(165, 180, 252, 0.12) 35%, var(--nx-canvas) 70%)',
      modalHeaderWashDark: 'linear-gradient(180deg, rgba(129, 140, 248, 0.20) 0%, rgba(99, 102, 241, 0.10) 35%, var(--nx-canvas) 70%)',
      statusBarHexLight: '#1E2952',
      statusBarHexDark: '#162040',
    };
  }

  // 3. Waktu Subuh (Subuh to Syuruq - 15m)
  if (currentMinutes < syuruqMins - 15) {
    return {
      phaseId: 'subuh',
      phaseLabelId: 'Waktu Subuh',
      phaseLabelAr: 'وقت الفجر',
      isApproachingPrayer: false,
      heroBgLight: 'linear-gradient(165deg, #134E4A 0%, #0F3D3E 48%, #0A2A2B 100%)',
      heroBgDark: 'linear-gradient(165deg, #0F3D3E 0%, #0A2A2B 48%, #061B1C 100%)',
      heroInkAccent: '#0F3D3E',
      prayerBannerBg: 'rgba(45, 212, 191, 0.20)',
      prayerBannerHoverBg: 'rgba(45, 212, 191, 0.30)',
      prayerBannerBorder: 'rgba(94, 234, 212, 0.42)',
      prayerAccentColor: '#5EEAD4',
      prayerEmblemBg: '#FFFFFF',
      prayerEmblemFg: '#0F3D3E',
      modalHeaderWashLight: 'linear-gradient(180deg, rgba(45, 212, 191, 0.25) 0%, rgba(94, 234, 212, 0.12) 35%, var(--nx-canvas) 70%)',
      modalHeaderWashDark: 'linear-gradient(180deg, rgba(45, 212, 191, 0.18) 0%, rgba(20, 184, 166, 0.10) 35%, var(--nx-canvas) 70%)',
      statusBarHexLight: '#134E4A',
      statusBarHexDark: '#0F3D3E',
    };
  }

  // 4. Waktu Syuruq (Syuruq - 15m to Dhuha)
  if (currentMinutes < dhuhaMins) {
    return {
      phaseId: 'syuruq',
      phaseLabelId: 'Waktu Syuruq',
      phaseLabelAr: 'وقت الشروق',
      isApproachingPrayer: false,
      heroBgLight: 'linear-gradient(165deg, #7C2D12 0%, #62220D 48%, #451A03 100%)',
      heroBgDark: 'linear-gradient(165deg, #62220D 0%, #451A03 48%, #2D1001 100%)',
      heroInkAccent: '#62220D',
      prayerBannerBg: 'rgba(251, 191, 36, 0.22)',
      prayerBannerHoverBg: 'rgba(251, 191, 36, 0.32)',
      prayerBannerBorder: 'rgba(252, 211, 77, 0.45)',
      prayerAccentColor: '#FCD34D',
      prayerEmblemBg: '#FFFFFF',
      prayerEmblemFg: '#62220D',
      modalHeaderWashLight: 'linear-gradient(180deg, rgba(251, 191, 36, 0.26) 0%, rgba(252, 211, 77, 0.14) 35%, var(--nx-canvas) 70%)',
      modalHeaderWashDark: 'linear-gradient(180deg, rgba(251, 191, 36, 0.18) 0%, rgba(245, 158, 11, 0.10) 35%, var(--nx-canvas) 70%)',
      statusBarHexLight: '#7C2D12',
      statusBarHexDark: '#62220D',
    };
  }

  // 5. Waktu Dhuha (Dhuha to 10:15 WIB / 615m)
  if (currentMinutes < 615) {
    return {
      phaseId: 'dhuha',
      phaseLabelId: 'Waktu Dhuha',
      phaseLabelAr: 'وقت الضحى',
      isApproachingPrayer: false,
      heroBgLight: 'linear-gradient(165deg, #14532D 0%, #0F4C2A 48%, #0B3E22 100%)',
      heroBgDark: 'linear-gradient(165deg, #0F4C2A 0%, #0B3E22 48%, #072916 100%)',
      heroInkAccent: '#0F4C2A',
      prayerBannerBg: 'rgba(217, 179, 108, 0.20)',
      prayerBannerHoverBg: 'rgba(217, 179, 108, 0.30)',
      prayerBannerBorder: 'rgba(217, 179, 108, 0.42)',
      prayerAccentColor: '#FDE68A',
      prayerEmblemBg: '#FFFFFF',
      prayerEmblemFg: '#0F4C2A',
      modalHeaderWashLight: 'linear-gradient(180deg, rgba(217, 179, 108, 0.26) 0%, rgba(253, 230, 138, 0.14) 35%, var(--nx-canvas) 70%)',
      modalHeaderWashDark: 'linear-gradient(180deg, rgba(217, 179, 108, 0.18) 0%, rgba(180, 83, 9, 0.10) 35%, var(--nx-canvas) 70%)',
      statusBarHexLight: '#14532D',
      statusBarHexDark: '#0F4C2A',
    };
  }

  // 6. Menjelang Siang (10:15 WIB to Dzuhur - 20m)
  if (currentMinutes < dzuhurMins - 20) {
    return {
      phaseId: 'menjelang_siang',
      phaseLabelId: 'Menjelang Siang',
      phaseLabelAr: 'قبيل الظهر',
      isApproachingPrayer: false,
      heroBgLight: 'linear-gradient(165deg, #155E75 0%, #0E4D64 48%, #083344 100%)',
      heroBgDark: 'linear-gradient(165deg, #0E4D64 0%, #083344 48%, #041F2B 100%)',
      heroInkAccent: '#0E4D64',
      prayerBannerBg: 'rgba(56, 189, 248, 0.20)',
      prayerBannerHoverBg: 'rgba(56, 189, 248, 0.30)',
      prayerBannerBorder: 'rgba(125, 211, 252, 0.42)',
      prayerAccentColor: '#7DD3FC',
      prayerEmblemBg: '#FFFFFF',
      prayerEmblemFg: '#0E4D64',
      modalHeaderWashLight: 'linear-gradient(180deg, rgba(56, 189, 248, 0.25) 0%, rgba(125, 211, 252, 0.12) 35%, var(--nx-canvas) 70%)',
      modalHeaderWashDark: 'linear-gradient(180deg, rgba(56, 189, 248, 0.18) 0%, rgba(14, 165, 233, 0.10) 35%, var(--nx-canvas) 70%)',
      statusBarHexLight: '#155E75',
      statusBarHexDark: '#0E4D64',
    };
  }

  // 7. Waktu Dzuhur (Dzuhur - 20m to Ashar - 30m)
  if (currentMinutes < asharMins - 30) {
    const isApproaching = currentMinutes < dzuhurMins;
    return {
      phaseId: 'dzuhur',
      phaseLabelId: isApproaching ? 'Menjelang Dzuhur' : 'Waktu Dzuhur',
      phaseLabelAr: isApproaching ? 'قبيل الظهر' : 'وقت الظهر',
      isApproachingPrayer: isApproaching,
      heroBgLight: 'linear-gradient(165deg, #115E59 0%, #0D4B47 48%, #083532 100%)',
      heroBgDark: 'linear-gradient(165deg, #0D4B47 0%, #083532 48%, #042220 100%)',
      heroInkAccent: '#0D4B47',
      prayerBannerBg: 'rgba(167, 243, 208, 0.18)',
      prayerBannerHoverBg: 'rgba(167, 243, 208, 0.28)',
      prayerBannerBorder: 'rgba(110, 231, 183, 0.40)',
      prayerAccentColor: '#6EE7B7',
      prayerEmblemBg: '#FFFFFF',
      prayerEmblemFg: '#0D4B47',
      modalHeaderWashLight: 'linear-gradient(180deg, rgba(167, 243, 208, 0.24) 0%, rgba(110, 231, 183, 0.12) 35%, var(--nx-canvas) 70%)',
      modalHeaderWashDark: 'linear-gradient(180deg, rgba(167, 243, 208, 0.16) 0%, rgba(52, 211, 153, 0.10) 35%, var(--nx-canvas) 70%)',
      statusBarHexLight: '#115E59',
      statusBarHexDark: '#0D4B47',
    };
  }

  // 8. Menjelang Ashar (Ashar - 30m to Ashar)
  if (currentMinutes < asharMins) {
    return {
      phaseId: 'menjelang_ashar',
      phaseLabelId: 'Menjelang Ashar',
      phaseLabelAr: 'قبيل العصر',
      isApproachingPrayer: true,
      heroBgLight: 'linear-gradient(165deg, #365314 0%, #28400F 48%, #1A2E05 100%)',
      heroBgDark: 'linear-gradient(165deg, #28400F 0%, #1A2E05 48%, #111F03 100%)',
      heroInkAccent: '#28400F',
      prayerBannerBg: 'rgba(217, 249, 157, 0.18)',
      prayerBannerHoverBg: 'rgba(217, 249, 157, 0.28)',
      prayerBannerBorder: 'rgba(190, 242, 100, 0.40)',
      prayerAccentColor: '#D9F99D',
      prayerEmblemBg: '#FFFFFF',
      prayerEmblemFg: '#28400F',
      modalHeaderWashLight: 'linear-gradient(180deg, rgba(217, 179, 157, 0.24) 0%, rgba(190, 242, 100, 0.12) 35%, var(--nx-canvas) 70%)',
      modalHeaderWashDark: 'linear-gradient(180deg, rgba(217, 249, 157, 0.16) 0%, rgba(132, 204, 22, 0.10) 35%, var(--nx-canvas) 70%)',
      statusBarHexLight: '#365314',
      statusBarHexDark: '#28400F',
    };
  }

  // 9. Waktu Ashar (Ashar to Ashar + 60m)
  if (currentMinutes < asharMins + 60) {
    return {
      phaseId: 'ashar',
      phaseLabelId: 'Waktu Ashar',
      phaseLabelAr: 'وقت العصر',
      isApproachingPrayer: false,
      heroBgLight: 'linear-gradient(165deg, #713F12 0%, #57300E 48%, #3B1F06 100%)',
      heroBgDark: 'linear-gradient(165deg, #57300E 0%, #3B1F06 48%, #251203 100%)',
      heroInkAccent: '#57300E',
      prayerBannerBg: 'rgba(253, 224, 71, 0.20)',
      prayerBannerHoverBg: 'rgba(253, 224, 71, 0.30)',
      prayerBannerBorder: 'rgba(250, 204, 21, 0.42)',
      prayerAccentColor: '#FDE047',
      prayerEmblemBg: '#FFFFFF',
      prayerEmblemFg: '#57300E',
      modalHeaderWashLight: 'linear-gradient(180deg, rgba(253, 224, 71, 0.25) 0%, rgba(250, 204, 21, 0.12) 35%, var(--nx-canvas) 70%)',
      modalHeaderWashDark: 'linear-gradient(180deg, rgba(253, 224, 71, 0.16) 0%, rgba(234, 179, 8, 0.10) 35%, var(--nx-canvas) 70%)',
      statusBarHexLight: '#713F12',
      statusBarHexDark: '#57300E',
    };
  }

  // 10. Waktu Sore (Ashar + 60m to Maghrib - 25m)
  if (currentMinutes < maghribMins - 25) {
    return {
      phaseId: 'sore',
      phaseLabelId: 'Waktu Sore',
      phaseLabelAr: 'وقت المساء',
      isApproachingPrayer: false,
      heroBgLight: 'linear-gradient(165deg, #7C2D12 0%, #5C200E 48%, #3E1508 100%)',
      heroBgDark: 'linear-gradient(165deg, #5C200E 0%, #3E1508 48%, #270C04 100%)',
      heroInkAccent: '#5C200E',
      prayerBannerBg: 'rgba(253, 186, 116, 0.22)',
      prayerBannerHoverBg: 'rgba(253, 186, 116, 0.32)',
      prayerBannerBorder: 'rgba(251, 146, 60, 0.45)',
      prayerAccentColor: '#FDBA74',
      prayerEmblemBg: '#FFFFFF',
      prayerEmblemFg: '#5C200E',
      modalHeaderWashLight: 'linear-gradient(180deg, rgba(253, 186, 116, 0.26) 0%, rgba(251, 146, 60, 0.14) 35%, var(--nx-canvas) 70%)',
      modalHeaderWashDark: 'linear-gradient(180deg, rgba(253, 186, 116, 0.18) 0%, rgba(249, 115, 22, 0.10) 35%, var(--nx-canvas) 70%)',
      statusBarHexLight: '#7C2D12',
      statusBarHexDark: '#5C200E',
    };
  }

  // 11. Menjelang Maghrib & Waktu Maghrib (Maghrib - 25m to Isya - 15m)
  if (currentMinutes < isyaMins - 15) {
    const isApproaching = currentMinutes < maghribMins;
    return {
      phaseId: 'menjelang_maghrib',
      phaseLabelId: isApproaching ? 'Menjelang Maghrib' : 'Waktu Maghrib',
      phaseLabelAr: isApproaching ? 'قبيل المغرب' : 'وقت المغرب',
      isApproachingPrayer: isApproaching,
      heroBgLight: 'linear-gradient(165deg, #581C87 0%, #431466 48%, #2E1047 100%)',
      heroBgDark: 'linear-gradient(165deg, #431466 0%, #2E1047 48%, #1B092A 100%)',
      heroInkAccent: '#431466',
      prayerBannerBg: 'rgba(244, 114, 182, 0.22)',
      prayerBannerHoverBg: 'rgba(244, 114, 182, 0.32)',
      prayerBannerBorder: 'rgba(249, 168, 212, 0.44)',
      prayerAccentColor: '#F9A8D4',
      prayerEmblemBg: '#FFFFFF',
      prayerEmblemFg: '#431466',
      modalHeaderWashLight: 'linear-gradient(180deg, rgba(244, 114, 182, 0.26) 0%, rgba(249, 168, 212, 0.14) 35%, var(--nx-canvas) 70%)',
      modalHeaderWashDark: 'linear-gradient(180deg, rgba(244, 114, 182, 0.18) 0%, rgba(236, 72, 153, 0.10) 35%, var(--nx-canvas) 70%)',
      statusBarHexLight: '#581C87',
      statusBarHexDark: '#431466',
    };
  }

  // 12. Menjelang Isya & Malam Hari (Isya - 15m to 24:00)
  const isApproachingIsya = currentMinutes < isyaMins;
  return {
    phaseId: 'isya',
    phaseLabelId: isApproachingIsya ? 'Menjelang Isya' : 'Malam & Isya',
    phaseLabelAr: isApproachingIsya ? 'قبيل العشاء' : 'وقت العشاء',
    isApproachingPrayer: isApproachingIsya,
    heroBgLight: 'linear-gradient(165deg, #1E1B4B 0%, #17153B 48%, #0F1026 100%)',
    heroBgDark: 'linear-gradient(165deg, #17153B 0%, #0F1026 48%, #090A17 100%)',
    heroInkAccent: '#17153B',
    prayerBannerBg: 'rgba(165, 180, 252, 0.20)',
    prayerBannerHoverBg: 'rgba(165, 180, 252, 0.30)',
    prayerBannerBorder: 'rgba(199, 210, 254, 0.40)',
    prayerAccentColor: '#C7D2FE',
    prayerEmblemBg: '#FFFFFF',
    prayerEmblemFg: '#17153B',
    modalHeaderWashLight: 'linear-gradient(180deg, rgba(165, 180, 252, 0.24) 0%, rgba(199, 210, 254, 0.12) 35%, var(--nx-canvas) 70%)',
    modalHeaderWashDark: 'linear-gradient(180deg, rgba(165, 180, 252, 0.16) 0%, rgba(129, 140, 248, 0.10) 35%, var(--nx-canvas) 70%)',
    statusBarHexLight: '#1E1B4B',
    statusBarHexDark: '#17153B',
  };
}

// ---------------------------------------------------------------------------
// Continuous polychromatic sky gradient engine
// ---------------------------------------------------------------------------

type Rgb = [number, number, number];

interface SkyKeyframe {
  phaseId: SolarPrayerPhaseId;
  zenith: Rgb;
  mid: Rgb;
  horizon: Rgb;
  glow: Rgb;
  bannerA: Rgb;
  bannerB: Rgb;
  accent: Rgb;
}

const hex = (h: string): Rgb => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];

function kf(
  phaseId: SolarPrayerPhaseId,
  zenith: string,
  mid: string,
  horizon: string,
  glow: string,
  bannerA: string,
  bannerB: string,
  accent: string
): SkyKeyframe {
  return {
    phaseId,
    zenith: hex(zenith),
    mid: hex(mid),
    horizon: hex(horizon),
    glow: hex(glow),
    bannerA: hex(bannerA),
    bannerB: hex(bannerB),
    accent: hex(accent),
  };
}

/** 12 sky palettes (Zenith → Mid-Sky → Horizon) + sun/moon glow + banner capsule gradient + accent. */
const SKY_KEYFRAMES: Record<SolarPrayerPhaseId, SkyKeyframe> = {
  tengah_malam: kf('tengah_malam', '#050B1A', '#0F2942', '#155263', '#7DD3FC', '#0EA5E9', '#38BDF8', '#7DD3FC'),
  menjelang_subuh: kf('menjelang_subuh', '#121036', '#311B61', '#632055', '#F0ABFC', '#A855F7', '#EC4899', '#F5D0FE'),
  subuh: kf('subuh', '#1E225A', '#0E4D64', '#0D6B68', '#5EEAD4', '#2DD4BF', '#38BDF8', '#99F6E4'),
  syuruq: kf('syuruq', '#1B3B5A', '#7C2D12', '#9E5A10', '#FCD34D', '#F59E0B', '#EA580C', '#FDE68A'),
  dhuha: kf('dhuha', '#064E3B', '#0F6942', '#316B24', '#FDE68A', '#10B981', '#EAB308', '#FDE68A'),
  menjelang_siang: kf('menjelang_siang', '#0C3C60', '#035E8A', '#0D6E7A', '#BAE6FD', '#0EA5E9', '#2DD4BF', '#BAE6FD'),
  dzuhur: kf('dzuhur', '#083D3A', '#0B5E46', '#1A6660', '#FDE68A', '#34D399', '#FBBF24', '#A7F3D0'),
  menjelang_ashar: kf('menjelang_ashar', '#164226', '#3E5C14', '#705210', '#D9F99D', '#A3E635', '#EAB308', '#D9F99D'),
  ashar: kf('ashar', '#472408', '#783B0F', '#965D09', '#FDE047', '#FACC15', '#F59E0B', '#FDE047'),
  sore: kf('sore', '#3D1C38', '#7A2815', '#9C3B11', '#FDBA74', '#FB923C', '#F43F5E', '#FDBA74'),
  menjelang_maghrib: kf('menjelang_maghrib', '#2A1057', '#731744', '#94291E', '#FDA4AF', '#F472B6', '#FB923C', '#FBCFE8'),
  isya: kf('isya', '#0B0F29', '#221B59', '#3F2469', '#C4B5FD', '#818CF8', '#C084FC', '#C7D2FE'),
};

const KEYFRAME_ORDER: SolarPrayerPhaseId[] = [
  'tengah_malam',
  'menjelang_subuh',
  'subuh',
  'syuruq',
  'dhuha',
  'menjelang_siang',
  'dzuhur',
  'menjelang_ashar',
  'ashar',
  'sore',
  'menjelang_maghrib',
  'isya',
];

const MAX_BG_LUMINANCE = 0.12; // guarantees >= 4.5:1 for 85% white text

function relLum([r, g, b]: Rgb): number {
  const f = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function clampLuminance(c: Rgb, maxLum: number = MAX_BG_LUMINANCE): Rgb {
  let out: Rgb = [...c] as Rgb;
  for (let i = 0; i < 32 && relLum(out) > maxLum; i++) {
    out = [out[0] * 0.94, out[1] * 0.94, out[2] * 0.94];
  }
  return [Math.round(out[0]), Math.round(out[1]), Math.round(out[2])];
}

function ensureMinLuminance(c: Rgb, minLum: number): Rgb {
  let out: Rgb = [...c] as Rgb;
  for (let i = 0; i < 32 && relLum(out) < minLum; i++) {
    out = [
      out[0] + (255 - out[0]) * 0.14,
      out[1] + (255 - out[1]) * 0.14,
      out[2] + (255 - out[2]) * 0.14,
    ];
  }
  return [Math.round(out[0]), Math.round(out[1]), Math.round(out[2])];
}

function smoothstep(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

function lerpRgb(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function toHex(c: Rgb): string {
  return (
    '#' +
    c
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

function rgbStr(c: Rgb, a: number): string {
  return `rgba(${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])}, ${a})`;
}

function scaleRgb(c: Rgb, k: number): Rgb {
  return [c[0] * k, c[1] * k, c[2] * k];
}

/** Minute anchors (peak of each phase) for the given day's prayer schedule. */
function getKeyframeAnchors(schedule: DailyPrayerSchedule): { id: SolarPrayerPhaseId; minute: number }[] {
  const find = (id: string) => schedule.allPrayers.find((p) => p.id === id)?.minutesFromMidnight;
  const subuh = find('subuh') ?? 300;
  const syuruq = find('syuruq') ?? subuh + 76;
  const dhuha = find('dhuha') ?? syuruq + 22;
  const dzuhur = find('dzuhur') ?? 744;
  const ashar = find('ashar') ?? 942;
  const maghrib = find('maghrib') ?? 1108;
  const isya = find('isya') ?? 1178;

  const raw: { id: SolarPrayerPhaseId; minute: number }[] = [
    { id: 'tengah_malam', minute: 120 },
    { id: 'menjelang_subuh', minute: subuh - 10 },
    { id: 'subuh', minute: subuh + 25 },
    { id: 'syuruq', minute: syuruq + 5 },
    { id: 'dhuha', minute: dhuha + 60 },
    { id: 'menjelang_siang', minute: dzuhur - 60 },
    { id: 'dzuhur', minute: dzuhur + 30 },
    { id: 'menjelang_ashar', minute: ashar - 20 },
    { id: 'ashar', minute: ashar + 30 },
    { id: 'sore', minute: maghrib - 50 },
    { id: 'menjelang_maghrib', minute: maghrib + 5 },
    { id: 'isya', minute: isya + 60 },
  ];
  // Defensive: keep strictly ascending in canonical order
  for (let i = 1; i < raw.length; i++) {
    if (raw[i].minute <= raw[i - 1].minute) raw[i].minute = raw[i - 1].minute + 1;
  }
  return raw;
}

const MAX_VISUAL_THEME_CACHE_SIZE = 48;
const VISUAL_THEME_CACHE = new Map<string, PrayerTimeVisualTheme>();
const NEXT_PRAYER_STATUS_CACHE = new Map<string, NextPrayerStatus>();
const MAX_QIBLA_CACHE_SIZE = 128;
const QIBLA_INFO_CACHE = new Map<string, QiblaMetadata>();

function setBoundedCacheEntry<K, V>(cache: Map<K, V>, key: K, value: V, maxSize: number): void {
  if (cache.size >= maxSize) {
    const firstKey = cache.keys().next().value;
    if (firstKey !== undefined) {
      cache.delete(firstKey);
    }
  }
  cache.set(key, value);
}

function buildTimeCoordsCacheKey(date: Date, coords?: PrayerCoordinates): string {
  const lat = coords ? coords.latitude.toFixed(4) : 'default';
  const lng = coords ? coords.longitude.toFixed(4) : 'default';
  const elev = coords?.elevation ?? '';
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}-${date.getHours()}:${date.getMinutes()}:${date.getSeconds()}|${lat},${lng},${elev}`;
}

/**
 * Computes the active atmospheric solar & prayer time visual theme.
 * Phase identity/labels are discrete (12 phases) while colours are interpolated
 * continuously minute-by-minute between the sky palettes of adjacent phases,
 * rendered as multi-hue (Zenith → Mid-Sky → Horizon) gradients with a sun/moon glow.
 */
export function getPrayerTimeVisualTheme(
  now: Date = new Date(),
  coords?: PrayerCoordinates
): PrayerTimeVisualTheme {
  const safeNow = Number.isNaN(now.getTime()) ? new Date() : now;
  const cacheKey = buildTimeCoordsCacheKey(safeNow, coords);
  const cachedTheme = VISUAL_THEME_CACHE.get(cacheKey);
  if (cachedTheme) {
    return cachedTheme;
  }
  const base = getDiscretePhaseTheme(safeNow, coords);
  const schedule = getDailyPrayerSchedule(safeNow, coords);
  const anchors = getKeyframeAnchors(schedule);
  const t = safeNow.getHours() * 60 + safeNow.getMinutes() + safeNow.getSeconds() / 60;

  // Find surrounding anchors (with midnight wrap)
  let prev = anchors[anchors.length - 1];
  let prevMinute = prev.minute - 1440;
  let next = anchors[0];
  let nextMinute = next.minute;
  if (t >= anchors[anchors.length - 1].minute) {
    prev = anchors[anchors.length - 1];
    prevMinute = prev.minute;
    next = anchors[0];
    nextMinute = next.minute + 1440;
  } else if (t >= anchors[0].minute) {
    for (let i = 0; i < anchors.length - 1; i++) {
      if (t >= anchors[i].minute && t < anchors[i + 1].minute) {
        prev = anchors[i];
        prevMinute = prev.minute;
        next = anchors[i + 1];
        nextMinute = next.minute;
        break;
      }
    }
  }

  const k = smoothstep((t - prevMinute) / Math.max(1, nextMinute - prevMinute));
  const A = SKY_KEYFRAMES[prev.id];
  const B = SKY_KEYFRAMES[next.id];

  const zenith = clampLuminance(lerpRgb(A.zenith, B.zenith, k));
  const mid = clampLuminance(lerpRgb(A.mid, B.mid, k));
  const horizon = clampLuminance(lerpRgb(A.horizon, B.horizon, k));
  const glow = lerpRgb(A.glow, B.glow, k);
  const bannerA = lerpRgb(A.bannerA, B.bannerA, k);
  const bannerB = lerpRgb(A.bannerB, B.bannerB, k);
  const accent = lerpRgb(A.accent, B.accent, k);

  const buildHero = (z: Rgb, m: Rgb, h: Rgb, glowAlpha: number) =>
    `radial-gradient(circle at 88% 22%, ${rgbStr(glow, glowAlpha)} 0%, rgba(0, 0, 0, 0) 58%), ` +
    `linear-gradient(128deg, ${toHex(z)} 0%, ${toHex(m)} 48%, ${toHex(h)} 100%)`;

  const buildSidebar = (z: Rgb, m: Rgb, h: Rgb, glowAlpha: number) =>
    `radial-gradient(circle at 88% 22%, ${rgbStr(glow, glowAlpha)} 0%, rgba(0, 0, 0, 0) 58%), ` +
    `linear-gradient(128deg, ${toHex(z)} 0%, ${toHex(m)} 48%, ${toHex(h)} 100%)`;

  const dz = scaleRgb(zenith, 0.72);
  const dm = scaleRgb(mid, 0.72);
  const dh = scaleRgb(horizon, 0.72);

  // Luminous accent ink over rich sky gradients (luminance >= 0.56 guarantees >= 5.0:1 over <= 0.12 bg and >= 11:1 for #0A0A0A medallions)
  const sidebarAccent = ensureMinLuminance(accent, 0.56);

  const visualResult: PrayerTimeVisualTheme = {
    ...base,
    heroBgLight: buildHero(zenith, mid, horizon, 0.2),
    heroBgDark: buildHero(dz, dm, dh, 0.14),
    heroInkAccent: toHex(dm),
    prayerBannerBg: `linear-gradient(135deg, ${rgbStr(bannerA, 0.28)} 0%, ${rgbStr(bannerB, 0.18)} 100%)`,
    prayerBannerHoverBg: `linear-gradient(135deg, ${rgbStr(bannerA, 0.4)} 0%, ${rgbStr(bannerB, 0.28)} 100%)`,
    prayerBannerBorder: rgbStr(accent, 0.45),
    prayerAccentColor: toHex(accent),
    prayerEmblemBg: '#FFFFFF',
    prayerEmblemFg: toHex(dm),
    modalHeaderWashLight:
      `radial-gradient(120% 58% at 50% 0%, ${rgbStr(glow, 0.56)} 0%, ${rgbStr(bannerA, 0.34)} 42%, rgba(255, 255, 255, 0) 80%), ` +
      `linear-gradient(180deg, ${rgbStr(bannerA, 0.42)} 0%, ${rgbStr(glow, 0.28)} 34%, ${rgbStr(bannerB, 0.12)} 64%, var(--nx-canvas) 96%)`,
    modalHeaderWashDark:
      `radial-gradient(120% 58% at 50% 0%, ${rgbStr(bannerA, 0.32)} 0%, ${rgbStr(bannerB, 0.16)} 44%, rgba(0, 0, 0, 0) 80%), ` +
      `linear-gradient(180deg, ${rgbStr(bannerA, 0.26)} 0%, ${rgbStr(bannerB, 0.14)} 38%, ${rgbStr(glow, 0.05)} 68%, var(--nx-canvas) 96%)`,
    statusBarHexLight: toHex(mid),
    statusBarHexDark: toHex(dm),
    sidebarBgLight: buildSidebar(zenith, mid, horizon, 0.2),
    sidebarBgDark: buildSidebar(dz, dm, dh, 0.14),
    sidebarGlowLight: `radial-gradient(circle at 100% 100%, ${rgbStr(glow, 0.18)} 0%, ${rgbStr(bannerB, 0.1)} 40%, transparent 72%)`,
    sidebarGlowDark: `radial-gradient(circle at 100% 100%, ${rgbStr(glow, 0.14)} 0%, ${rgbStr(bannerB, 0.08)} 40%, transparent 72%)`,
    sidebarActiveBgLight: `linear-gradient(135deg, rgba(255, 255, 255, 0.22) 0%, ${rgbStr(bannerA, 0.28)} 58%, ${rgbStr(bannerB, 0.2)} 100%)`,
    sidebarActiveBgDark: `linear-gradient(135deg, rgba(255, 255, 255, 0.17) 0%, ${rgbStr(bannerA, 0.24)} 58%, ${rgbStr(bannerB, 0.18)} 100%)`,
    sidebarActiveBorderLight: rgbStr(sidebarAccent, 0.52),
    sidebarActiveBorderDark: rgbStr(sidebarAccent, 0.44),
    sidebarHoverBgLight: 'rgba(255, 255, 255, 0.13)',
    sidebarHoverBgDark: 'rgba(255, 255, 255, 0.10)',
    sidebarHoverBorderLight: 'rgba(255, 255, 255, 0.24)',
    sidebarHoverBorderDark: 'rgba(255, 255, 255, 0.20)',
    sidebarIndicatorLight: `linear-gradient(180deg, ${toHex(sidebarAccent)} 0%, ${toHex(bannerB)} 100%)`,
    sidebarIndicatorDark: `linear-gradient(180deg, ${toHex(sidebarAccent)} 0%, ${toHex(bannerB)} 100%)`,
    sidebarAccentColorLight: toHex(sidebarAccent),
    sidebarAccentColorDark: toHex(sidebarAccent),
    sidebarAccentSoftLight: rgbStr(sidebarAccent, 0.18),
    sidebarAccentSoftDark: rgbStr(sidebarAccent, 0.16),
    sidebarWatermarkHexLight: '#FFFFFF',
    sidebarWatermarkHexDark: '#FFFFFF',
  };
  setBoundedCacheEntry(VISUAL_THEME_CACHE, cacheKey, visualResult, MAX_VISUAL_THEME_CACHE_SIZE);
  return visualResult;
}

export const SKY_KEYFRAME_PHASES = KEYFRAME_ORDER;

/**
 * Returns a representative Date for a given solar/prayer phase based on that day's prayer schedule.
 * Useful for deterministic testing, previews, and developer mode simulation.
 */
export function getRepresentativeDateForPhase(
  phaseId: SolarPrayerPhaseId,
  baseDate: Date = new Date(),
  subVariant: 'approaching' | 'standard' = 'standard'
): Date {
  const safeDate = Number.isNaN(baseDate.getTime()) ? new Date() : new Date(baseDate);
  const schedule = getDailyPrayerSchedule(safeDate);

  const subuhMins = schedule.mainPrayers.find((p) => p.id === 'subuh')?.minutesFromMidnight ?? 286;
  const syuruqMins = schedule.mainPrayers.find((p) => p.id === 'syuruq')?.minutesFromMidnight ?? 362;
  const dhuhaMins = schedule.sunnahPrayers.find((p) => p.id === 'dhuha')?.minutesFromMidnight ?? (syuruqMins + 22);
  const dzuhurMins = schedule.mainPrayers.find((p) => p.id === 'dzuhur')?.minutesFromMidnight ?? 729;
  const asharMins = schedule.mainPrayers.find((p) => p.id === 'ashar')?.minutesFromMidnight ?? 926;
  const maghribMins = schedule.mainPrayers.find((p) => p.id === 'maghrib')?.minutesFromMidnight ?? 1092;
  const isyaMins = schedule.mainPrayers.find((p) => p.id === 'isya')?.minutesFromMidnight ?? 1162;

  let targetMins: number;

  switch (phaseId) {
    case 'tengah_malam':
      targetMins = 120; // 02:00 WIB
      break;
    case 'menjelang_subuh':
      targetMins = Math.max(0, subuhMins - 10);
      break;
    case 'subuh':
      targetMins = subuhMins + 20;
      break;
    case 'syuruq':
      targetMins = syuruqMins + 10;
      break;
    case 'dhuha':
      targetMins = dhuhaMins + 60; // ~08:30 WIB
      break;
    case 'menjelang_siang':
      targetMins = Math.min(dzuhurMins - 25, 660); // 11:00 WIB
      break;
    case 'dzuhur':
      targetMins = subVariant === 'approaching' ? dzuhurMins - 10 : dzuhurMins + 25;
      break;
    case 'menjelang_ashar':
      targetMins = asharMins - 15;
      break;
    case 'ashar':
      targetMins = asharMins + 25;
      break;
    case 'sore':
      targetMins = Math.min(maghribMins - 40, asharMins + 80); // ~17:15 WIB
      break;
    case 'menjelang_maghrib':
      targetMins = subVariant === 'approaching' ? maghribMins - 12 : maghribMins + 15;
      break;
    case 'isya':
      targetMins = subVariant === 'approaching' ? isyaMins - 8 : isyaMins + 50; // ~20:30 WIB
      break;
    default:
      targetMins = 720;
  }

  const hours = Math.floor(targetMins / 60);
  const minutes = targetMins % 60;
  safeDate.setHours(hours, minutes, 0, 0);
  return safeDate;
}

/**
 * Calculates the upcoming prayer, countdown text, and progress arc percentage (0..100).
 */
export function getNextPrayerStatus(
  now: Date = new Date(),
  coords?: PrayerCoordinates
): NextPrayerStatus {
  const safeNow = Number.isNaN(now.getTime()) ? new Date() : now;
  const cacheKey = buildTimeCoordsCacheKey(safeNow, coords);
  const cachedStatus = NEXT_PRAYER_STATUS_CACHE.get(cacheKey);
  if (cachedStatus) {
    return cachedStatus;
  }
  const schedule = getDailyPrayerSchedule(safeNow, coords);
  const visualTheme = getPrayerTimeVisualTheme(safeNow, coords);
  const { mainPrayers } = schedule;

  const currentMinutes = safeNow.getHours() * 60 + safeNow.getMinutes();
  const currentSecondsTotal =
    safeNow.getHours() * 3600 + safeNow.getMinutes() * 60 + safeNow.getSeconds();

  const nextIdx = mainPrayers.findIndex((p) => p.minutesFromMidnight > currentMinutes);
  let nextPrayer: PrayerTimeEntry;
  let previousPrayer: PrayerTimeEntry;
  let remainingMinutes: number;
  let remainingSecondsTotal: number;
  let totalWindowMinutes: number;
  let elapsedMinutes: number;

  if (nextIdx === -1) {
    // After Isya -> next is tomorrow's Subuh
    nextPrayer = mainPrayers[0];
    previousPrayer = mainPrayers[mainPrayers.length - 1];
    remainingMinutes = 1440 - currentMinutes + nextPrayer.minutesFromMidnight;
    remainingSecondsTotal = 86400 - currentSecondsTotal + nextPrayer.minutesFromMidnight * 60;
    totalWindowMinutes = 1440 - previousPrayer.minutesFromMidnight + nextPrayer.minutesFromMidnight;
    elapsedMinutes = currentMinutes - previousPrayer.minutesFromMidnight;
  } else if (nextIdx === 0) {
    // Before Subuh -> previous was yesterday's Isya
    nextPrayer = mainPrayers[0];
    previousPrayer = mainPrayers[mainPrayers.length - 1];
    remainingMinutes = nextPrayer.minutesFromMidnight - currentMinutes;
    remainingSecondsTotal = nextPrayer.minutesFromMidnight * 60 - currentSecondsTotal;
    totalWindowMinutes = 1440 - previousPrayer.minutesFromMidnight + nextPrayer.minutesFromMidnight;
    elapsedMinutes = 1440 - previousPrayer.minutesFromMidnight + currentMinutes;
  } else {
    nextPrayer = mainPrayers[nextIdx];
    previousPrayer = mainPrayers[nextIdx - 1];
    remainingMinutes = nextPrayer.minutesFromMidnight - currentMinutes;
    remainingSecondsTotal = nextPrayer.minutesFromMidnight * 60 - currentSecondsTotal;
    totalWindowMinutes = Math.max(1, nextPrayer.minutesFromMidnight - previousPrayer.minutesFromMidnight);
    elapsedMinutes = Math.max(0, currentMinutes - previousPrayer.minutesFromMidnight);
  }

  const safeRemainingSeconds = Math.max(0, remainingSecondsTotal);
  const countdownHours = Math.floor(safeRemainingSeconds / 3600);
  const countdownMinutes = Math.floor((safeRemainingSeconds % 3600) / 60);
  const countdownSeconds = safeRemainingSeconds % 60;
  const pad2 = (n: number) => String(Math.max(0, n)).padStart(2, '0');
  const countdownFormatted = `${pad2(countdownHours)} | ${pad2(countdownMinutes)} | ${pad2(countdownSeconds)}`;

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

  const statusResult: NextPrayerStatus = {
    nextPrayer,
    previousPrayer,
    remainingMinutes: safeRemaining,
    remainingHours,
    remainingMinsPart,
    remainingSeconds: safeRemainingSeconds,
    countdownHours,
    countdownMinutes,
    countdownSeconds,
    countdownFormatted,
    remainingTextId,
    remainingTextAr,
    shortCountdownId,
    shortCountdownAr,
    progressPercent,
    schedule,
    visualTheme,
  };
  setBoundedCacheEntry(NEXT_PRAYER_STATUS_CACHE, cacheKey, statusResult, MAX_VISUAL_THEME_CACHE_SIZE);
  return statusResult;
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
 * Returns Qibla compass metadata for Yayasan Pondok Pesantren At Tibyan or custom location (Kemenag RI standard).
 */
const BARE_DEFAULT_QIBLA_KEY = 'default||';
let lastQiblaLat: number | undefined;
let lastQiblaLng: number | undefined;
let lastQiblaElev: number | undefined;
let lastQiblaLabelId: string | undefined;
let lastQiblaLabelAr: string | undefined;
let lastQiblaKey = '';

export function getTibyanQiblaInfo(
  coords?: PrayerCoordinates,
  locationLabelId?: string,
  locationLabelAr?: string
): QiblaMetadata {
  if (!coords && !locationLabelId && !locationLabelAr) {
    const bareCached = QIBLA_INFO_CACHE.get(BARE_DEFAULT_QIBLA_KEY);
    if (bareCached) {
      return bareCached;
    }
  } else if (
    coords &&
    lastQiblaKey &&
    coords.latitude === lastQiblaLat &&
    coords.longitude === lastQiblaLng &&
    coords.elevation === lastQiblaElev &&
    (locationLabelId || '') === (lastQiblaLabelId || '') &&
    (locationLabelAr || '') === (lastQiblaLabelAr || '')
  ) {
    const cachedSame = QIBLA_INFO_CACHE.get(lastQiblaKey);
    if (cachedSame) {
      return cachedSame;
    }
  }

  const qiblaKey = `${coords ? `${coords.latitude.toFixed(6)},${coords.longitude.toFixed(6)},${coords.elevation ?? ''}` : 'default'}|${locationLabelId || ''}|${locationLabelAr || ''}`;
  lastQiblaLat = coords?.latitude;
  lastQiblaLng = coords?.longitude;
  lastQiblaElev = coords?.elevation;
  lastQiblaLabelId = locationLabelId;
  lastQiblaLabelAr = locationLabelAr;
  lastQiblaKey = qiblaKey;

  const cachedQibla = QIBLA_INFO_CACHE.get(qiblaKey);
  if (cachedQibla) {
    return cachedQibla;
  }

  let metadata: QiblaMetadata;
  if (
    coords &&
    (Math.abs(coords.latitude - TIBYAN_DEFAULT_COORDINATES.latitude) > 0.001 ||
      Math.abs(coords.longitude - TIBYAN_DEFAULT_COORDINATES.longitude) > 0.001)
  ) {
    const qibla = calculateQibla(coords.latitude, coords.longitude);
    const elev = coords.elevation ?? 25;
    metadata = {
      bearingDegrees: qibla.bearingDegrees,
      locationId: locationLabelId || 'Lokasi Terpilih',
      locationAr: locationLabelAr || 'الموقع المحدد',
      authorityId: 'Standar Hisab Astronomi Kemenag RI',
      authorityAr: 'معيار الحساب الفلكي لوزارة الشؤون الدينية',
      distanceLabelId: `${qibla.distanceKm.toLocaleString('id-ID')} km ke Ka'bah`,
      distanceLabelAr: `${qibla.distanceKm} كم إلى الكعبة`,
      elevationLabelId: `${elev} m di atas permukaan laut`,
      elevationLabelAr: `${elev} م فوق سطح البحر`,
      directionHintId: qibla.directionHintId,
      directionHintAr: qibla.directionHintAr,
    };
  } else {
    const defaultElev = coords?.elevation ?? 27;
    metadata = {
      bearingDegrees: 293,
      locationId: locationLabelId || 'Deli Serdang — Medan',
      locationAr: locationLabelAr || 'ديلي سيردانغ — ميدان',
      authorityId: 'Yayasan Ponpes At Tibyan (Standar Kemenag RI)',
      authorityAr: 'مؤسسة معهد التبيان الإسلامي (معيار وزارة الشؤون الدينية)',
      distanceLabelId: "6.666 km ke Ka'bah",
      distanceLabelAr: '6666 كم إلى الكعبة',
      elevationLabelId: `${defaultElev} m di atas permukaan laut`,
      elevationLabelAr: `${defaultElev} م فوق سطح البحر`,
      directionHintId: 'Arah Kiblat 293° BBL',
      directionHintAr: 'اتجاه القبلة 293° شمال غرب',
    };
  }

  setBoundedCacheEntry(QIBLA_INFO_CACHE, qiblaKey, metadata, MAX_QIBLA_CACHE_SIZE);
  return metadata;
}
