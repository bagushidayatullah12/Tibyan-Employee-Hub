package id.sch.attibyan.employeehub;

import java.util.Calendar;
import java.util.Locale;

/**
 * Pure Java port of Kemenag RI prayer time calculations (mirrors prayerAstronomy.ts & prayerTimes.ts)
 * so offline & closed-app native Android alarms fire at the exact same minute as the web app.
 */
public final class TibyanPrayerCalculator {
    private static final double D2R = Math.PI / 180.0;
    private static final double R2D = 180.0 / Math.PI;

    public static final double DEFAULT_LATITUDE = 3.5952;
    public static final double DEFAULT_LONGITUDE = 98.6722;
    public static final double DEFAULT_ELEVATION = 27.0;

    public static final String[] OBLIGATORY_IDS = new String[]{
            "subuh", "dzuhur", "ashar", "maghrib", "isya"
    };

    private TibyanPrayerCalculator() {
    }

    public static final class PrayerEntry {
        public final String id;
        public final String labelId;
        public final String labelAr;
        public final int minutesFromMidnight;
        public final String formattedTime;

        public PrayerEntry(String id, String labelId, String labelAr, int minutesFromMidnight) {
            this.id = id;
            this.labelId = labelId;
            this.labelAr = labelAr;
            this.minutesFromMidnight = normalizeMinutes(minutesFromMidnight);
            this.formattedTime = formatMinutesToHHMM(this.minutesFromMidnight);
        }
    }

    private static int normalizeMinutes(int totalMinutes) {
        return ((totalMinutes % 1440) + 1440) % 1440;
    }

    public static String formatMinutesToHHMM(int totalMinutes) {
        int norm = normalizeMinutes(totalMinutes);
        int hh = norm / 60;
        int mm = norm % 60;
        return String.format(Locale.US, "%02d:%02d", hh, mm);
    }

    private static double getJulianDay(int year, int month, int day) {
        int y = year;
        int m = month;
        if (m <= 2) {
            y -= 1;
            m += 12;
        }
        int a = (int) Math.floor(y / 100.0);
        int b = 2 - a + (int) Math.floor(a / 4.0);
        return Math.floor(365.25 * (y + 4716))
                + Math.floor(30.6001 * (m + 1))
                + day
                + b
                - 1524.5;
    }

    private static double getHourAngle(double altitudeDegrees, double latitudeDegrees, double declinationDegrees) {
        double cosH = (Math.sin(altitudeDegrees * D2R)
                - Math.sin(latitudeDegrees * D2R) * Math.sin(declinationDegrees * D2R))
                / (Math.cos(latitudeDegrees * D2R) * Math.cos(declinationDegrees * D2R));
        if (cosH > 1.0) return 0.0;
        if (cosH < -1.0) return 12.0;
        return (Math.acos(cosH) * R2D) / 15.0;
    }

    /**
     * Computes the 5 obligatory prayers [Subuh, Dzuhur, Ashar, Maghrib, Isya] for the given calendar day.
     */
    public static PrayerEntry[] getDailyObligatoryPrayers(
            Calendar cal,
            double latitude,
            double longitude,
            int timezoneOffset
    ) {
        boolean isCustomCoords =
                Math.abs(latitude - DEFAULT_LATITUDE) > 0.001
                        || Math.abs(longitude - DEFAULT_LONGITUDE) > 0.001;

        int subuhMins;
        int dzuhurMins;
        int asharMins;
        int maghribMins;
        int isyaMins;

        if (isCustomCoords) {
            int year = cal.get(Calendar.YEAR);
            int month = cal.get(Calendar.MONTH) + 1;
            int day = cal.get(Calendar.DAY_OF_MONTH);

            double jd = getJulianDay(year, month, day);
            double d = jd - 2451545.0;
            double g = ((357.529 + 0.98560028 * d) % 360.0 + 360.0) % 360.0;
            double q = ((280.459 + 0.98564736 * d) % 360.0 + 360.0) % 360.0;
            double l = ((q + 1.915 * Math.sin(g * D2R) + 0.02 * Math.sin(2.0 * g * D2R)) % 360.0 + 360.0) % 360.0;
            double e = 23.439 - 0.00000036 * d;

            double sinL = Math.sin(l * D2R);
            double cosL = Math.cos(l * D2R);
            double sinE = Math.sin(e * D2R);
            double cosE = Math.cos(e * D2R);

            double ra = Math.atan2(cosE * sinL, cosL) * R2D;
            ra = ((ra % 360.0) + 360.0) % 360.0;

            double declination = Math.asin(sinE * sinL) * R2D;
            double equationOfTime = 4.0 * ((((q - ra + 540.0) % 360.0 + 360.0) % 360.0) - 180.0);

            int tz = timezoneOffset != 0
                    ? timezoneOffset
                    : (longitude < 110.0 ? 7 : (longitude < 125.0 ? 8 : 9));

            double solarNoonHours = 12.0 + tz - longitude / 15.0 - equationOfTime / 60.0;

            double subuhHA = getHourAngle(-20.0, latitude, declination);
            double asharAlt = Math.atan(1.0 / (1.0 + Math.tan(Math.abs(latitude - declination) * D2R))) * R2D;
            double asharHA = getHourAngle(asharAlt, latitude, declination);
            double sunsetAlt = -0.8333 - 0.0347 * Math.sqrt(Math.max(0.0, DEFAULT_ELEVATION));
            double sunsetHA = getHourAngle(sunsetAlt, latitude, declination);
            double isyaHA = getHourAngle(-18.0, latitude, declination);

            final int ihtiyat = 2;
            subuhMins = normalizeMinutes((int) Math.round((solarNoonHours - subuhHA) * 60.0) + ihtiyat);
            dzuhurMins = normalizeMinutes((int) Math.round(solarNoonHours * 60.0) + ihtiyat);
            asharMins = normalizeMinutes((int) Math.round((solarNoonHours + asharHA) * 60.0) + ihtiyat);
            maghribMins = normalizeMinutes((int) Math.round((solarNoonHours + sunsetHA) * 60.0) + ihtiyat);
            isyaMins = normalizeMinutes((int) Math.round((solarNoonHours + isyaHA) * 60.0) + ihtiyat);
        } else {
            int dayOfYear = Math.max(1, Math.min(366, cal.get(Calendar.DAY_OF_YEAR)));
            double rad = ((2.0 * Math.PI) / 365.0) * (dayOfYear - 81);
            double eot = 9.87 * Math.sin(2.0 * rad) - 7.53 * Math.cos(rad) - 1.5 * Math.sin(rad);
            int seasonalSpanOffset = (int) Math.round(4.0 * Math.sin(rad));
            int transitOffset = (int) Math.round(-eot);

            subuhMins = 300 + transitOffset - (int) Math.round(seasonalSpanOffset * 0.5);
            dzuhurMins = 744 + transitOffset;
            asharMins = 942 + transitOffset + (int) Math.round(seasonalSpanOffset * 0.4);
            maghribMins = 1108 + transitOffset + (int) Math.round(seasonalSpanOffset * 0.5);
            isyaMins = 1178 + transitOffset + (int) Math.round(seasonalSpanOffset * 0.5);
        }

        return new PrayerEntry[]{
                new PrayerEntry("subuh", "Subuh", "الفجر", subuhMins),
                new PrayerEntry("dzuhur", "Dzuhur", "الظهر", dzuhurMins),
                new PrayerEntry("ashar", "Ashar", "العصر", asharMins),
                new PrayerEntry("maghrib", "Maghrib", "المغرب", maghribMins),
                new PrayerEntry("isya", "Isya", "العشاء", isyaMins),
        };
    }
}
