package id.sch.attibyan.employeehub;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import java.util.Calendar;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import org.json.JSONObject;

/**
 * Schedules and triggers native Android Heads-Up + Lockscreen push alerts whenever any of the 5
 * daily obligatory prayer times begins, independent of role or WebView lifecycle.
 */
public final class TibyanPrayerScheduler {
    private static final String PREFS_NAME = "tibyan_push_prefs";
    private static final String KEY_PRAYER_CONFIG = "tibyan_prayer_config_json";
    private static final String KEY_PRAYER_SESSION_ACTIVE = "tibyan_prayer_session_active";
    private static final int ALARM_REQUEST_CODE = 7720;
    private static final int GRACE_WINDOW_SECONDS = 45 * 60;
    private static final int EARLY_TOLERANCE_SECONDS = 30;

    public static final String ACTION_PRAYER_ALARM = "id.sch.attibyan.employeehub.ACTION_PRAYER_ALARM";
    public static final String EXTRA_PRAYER_ID = "extra_prayer_id";
    public static final String EXTRA_DATE_KEY = "extra_date_key";

    private TibyanPrayerScheduler() {
    }

    public static final class PrayerConfig {
        public boolean enabled = true;
        public double latitude = TibyanPrayerCalculator.DEFAULT_LATITUDE;
        public double longitude = TibyanPrayerCalculator.DEFAULT_LONGITUDE;
        public int timezoneOffset = 7;
        public String timezoneLabel = "WIB";
        public String locationNameId = "Ponpes At Tibyan";
        public String locationNameAr = "معهد التبيان";
        public String locale = "id";
        public final Map<String, Boolean> prayers = new HashMap<>();

        public PrayerConfig() {
            for (String id : TibyanPrayerCalculator.OBLIGATORY_IDS) {
                prayers.put(id, Boolean.TRUE);
            }
        }

        public boolean isPrayerEnabled(String id) {
            Boolean val = prayers.get(id);
            return val == null || val;
        }
    }

    public static synchronized void saveConfigFromJson(Context context, String jsonStr) {
        if (context == null || jsonStr == null || jsonStr.trim().isEmpty()) return;
        try {
            // Validate JSON before storing
            new JSONObject(jsonStr);
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit()
                    .putString(KEY_PRAYER_CONFIG, jsonStr)
                    .putBoolean(KEY_PRAYER_SESSION_ACTIVE, true)
                    .apply();
        } catch (Throwable ignored) {
        }
    }

    public static synchronized void setSessionActive(Context context, boolean active) {
        if (context == null) return;
        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit().putBoolean(KEY_PRAYER_SESSION_ACTIVE, active).apply();
        } catch (Throwable ignored) {
        }
    }

    public static boolean isSessionActive(Context context) {
        if (context == null) return false;
        if (TibyanNotificationHelper.readUserContext(context) != null) {
            return true;
        }
        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            return prefs.getBoolean(KEY_PRAYER_SESSION_ACTIVE, true);
        } catch (Throwable ignored) {
            return true;
        }
    }

    public static PrayerConfig loadConfig(Context context) {
        PrayerConfig config = new PrayerConfig();
        if (context == null) return config;

        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            String raw = prefs.getString(KEY_PRAYER_CONFIG, null);
            if (raw != null && !raw.isEmpty()) {
                JSONObject obj = new JSONObject(raw);
                config.enabled = obj.optBoolean("enabled", true);
                config.latitude = obj.optDouble("latitude", TibyanPrayerCalculator.DEFAULT_LATITUDE);
                config.longitude = obj.optDouble("longitude", TibyanPrayerCalculator.DEFAULT_LONGITUDE);
                config.timezoneOffset = obj.optInt("timezoneOffset", 7);
                String tzLabel = obj.optString("timezoneLabel", "WIB");
                if (!tzLabel.isEmpty()) config.timezoneLabel = tzLabel;
                String locId = obj.optString("locationNameId", "");
                if (!locId.isEmpty()) config.locationNameId = locId;
                String locAr = obj.optString("locationNameAr", "");
                if (!locAr.isEmpty()) config.locationNameAr = locAr;
                String loc = obj.optString("locale", "id");
                config.locale = "ar".equalsIgnoreCase(loc) ? "ar" : "id";

                JSONObject prayerMap = obj.optJSONObject("prayers");
                if (prayerMap != null) {
                    for (String id : TibyanPrayerCalculator.OBLIGATORY_IDS) {
                        if (prayerMap.has(id)) {
                            config.prayers.put(id, prayerMap.optBoolean(id, true));
                        }
                    }
                }
            }
        } catch (Throwable ignored) {
        }

        return config;
    }

    private static String formatDateKey(Calendar cal) {
        return String.format(
                Locale.US,
                "%04d-%02d-%02d",
                cal.get(Calendar.YEAR),
                cal.get(Calendar.MONTH) + 1,
                cal.get(Calendar.DAY_OF_MONTH)
        );
    }

    /**
     * Checks whether any of the 5 obligatory prayers has entered (-30s..45m Doze-resilient window)
     * and dispatches an unseen native Android Heads-Up alert shared across JS & Java dedup stores.
     */
    public static void checkDuePrayersAndNotify(Context context) {
        if (context == null) return;
        final Context appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;

        // Only notify while an active session is enabled on this device (not explicitly signed out)
        if (!isSessionActive(appCtx)) return;

        PrayerConfig config = loadConfig(appCtx);
        if (!config.enabled) return;

        Calendar now = Calendar.getInstance();
        String dateKey = formatDateKey(now);
        int nowTotalSeconds =
                now.get(Calendar.HOUR_OF_DAY) * 3600
                        + now.get(Calendar.MINUTE) * 60
                        + now.get(Calendar.SECOND);

        TibyanPrayerCalculator.PrayerEntry[] entries =
                TibyanPrayerCalculator.getDailyObligatoryPrayers(
                        now,
                        config.latitude,
                        config.longitude,
                        config.timezoneOffset
                );

        boolean isAr = "ar".equalsIgnoreCase(config.locale);
        String locLabel = isAr ? config.locationNameAr : config.locationNameId;

        for (TibyanPrayerCalculator.PrayerEntry entry : entries) {
            if (!config.isPrayerEnabled(entry.id)) continue;

            int entrySeconds = entry.minutesFromMidnight * 60;
            int elapsed = nowTotalSeconds - entrySeconds;
            if (elapsed >= -EARLY_TOLERANCE_SECONDS && elapsed < GRACE_WINDOW_SECONDS) {
                String notifId = "prayer-" + entry.id + "-" + dateKey;
                if (TibyanNotificationHelper.isNotificationSeen(appCtx, notifId)) {
                    continue;
                }

                String title;
                String body;
                if (isAr) {
                    title = "حان الآن موعد صلاة " + entry.labelAr + " (" + entry.formattedTime + ")";
                    body = "دخل وقت صلاة " + entry.labelAr + " المفروضة حسب توقيت " + locLabel + ". حيّ على الصلاة، تقبل الله طاعتكم.";
                } else {
                    title = "Masuk Waktu Sholat " + entry.labelId + " (" + entry.formattedTime + " " + config.timezoneLabel + ")";
                    body = "Telah masuk waktu sholat fardhu " + entry.labelId + " untuk wilayah " + locLabel + ". Mari tunaikan sholat berjamaah tepat waktu.";
                }

                TibyanNotificationHelper.showHeadsUpNotification(appCtx, notifId, title, body, "/");
            }
        }
    }

    /**
     * Arms AlarmManager (exact when allowed, otherwise setAndAllowWhileIdle) plus offline JobScheduler backup
     * for the next upcoming unseen obligatory prayer (today or tomorrow Subuh) without restricted permissions.
     */
    public static void scheduleNextPrayerAlarm(Context context) {
        if (context == null) return;
        final Context appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;

        if (!isSessionActive(appCtx)) {
            cancelNextAlarm(appCtx);
            return;
        }

        PrayerConfig config = loadConfig(appCtx);
        if (!config.enabled) {
            cancelNextAlarm(appCtx);
            return;
        }

        long nowMs = System.currentTimeMillis();
        long nextTriggerMs = -1L;
        String nextPrayerId = null;
        String nextDateKey = null;

        for (int dayOffset = 0; dayOffset <= 1 && nextTriggerMs <= 0L; dayOffset++) {
            Calendar dayCal = Calendar.getInstance();
            dayCal.add(Calendar.DAY_OF_MONTH, dayOffset);
            dayCal.set(Calendar.SECOND, 0);
            dayCal.set(Calendar.MILLISECOND, 0);
            String dateKey = formatDateKey(dayCal);

            TibyanPrayerCalculator.PrayerEntry[] entries =
                    TibyanPrayerCalculator.getDailyObligatoryPrayers(
                            dayCal,
                            config.latitude,
                            config.longitude,
                            config.timezoneOffset
                    );

            for (TibyanPrayerCalculator.PrayerEntry entry : entries) {
                if (!config.isPrayerEnabled(entry.id)) continue;

                String notifId = "prayer-" + entry.id + "-" + dateKey;
                if (TibyanNotificationHelper.isNotificationSeen(appCtx, notifId)) {
                    continue;
                }

                Calendar fireCal = (Calendar) dayCal.clone();
                fireCal.set(Calendar.HOUR_OF_DAY, entry.minutesFromMidnight / 60);
                fireCal.set(Calendar.MINUTE, entry.minutesFromMidnight % 60);
                fireCal.set(Calendar.SECOND, 0);
                fireCal.set(Calendar.MILLISECOND, 0);

                long fireMs = fireCal.getTimeInMillis();
                if (fireMs > nowMs) {
                    nextTriggerMs = fireMs;
                    nextPrayerId = entry.id;
                    nextDateKey = dateKey;
                    break;
                }
            }
        }

        if (nextTriggerMs <= 0L) return;

        try {
            AlarmManager am = (AlarmManager) appCtx.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;

            Intent intent = new Intent(appCtx, TibyanPrayerAlarmReceiver.class)
                    .setAction(ACTION_PRAYER_ALARM)
                    .addFlags(Intent.FLAG_RECEIVER_FOREGROUND);
            if (nextPrayerId != null) {
                intent.putExtra(EXTRA_PRAYER_ID, nextPrayerId);
            }
            if (nextDateKey != null) {
                intent.putExtra(EXTRA_DATE_KEY, nextDateKey);
            }
            int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
            PendingIntent pi = PendingIntent.getBroadcast(appCtx, ALARM_REQUEST_CODE, intent, flags);
            am.cancel(pi);

            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
                try {
                    am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, nextTriggerMs, pi);
                } catch (SecurityException ignored) {
                    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, nextTriggerMs, pi);
                }
            } else if (am.canScheduleExactAlarms()) {
                try {
                    am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, nextTriggerMs, pi);
                } catch (SecurityException ignored) {
                    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, nextTriggerMs, pi);
                }
            } else {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, nextTriggerMs, pi);
            }

            TibyanKeepAliveJobService.schedulePrayerBackup(appCtx, Math.max(1000L, nextTriggerMs - nowMs));
        } catch (Throwable ignored) {
        }
    }

    public static void cancelNextAlarm(Context context) {
        if (context == null) return;
        try {
            Context appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;
            AlarmManager am = (AlarmManager) appCtx.getSystemService(Context.ALARM_SERVICE);
            if (am != null) {
                Intent intent = new Intent(appCtx, TibyanPrayerAlarmReceiver.class)
                        .setAction(ACTION_PRAYER_ALARM);
                int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
                PendingIntent pi = PendingIntent.getBroadcast(appCtx, ALARM_REQUEST_CODE, intent, flags);
                am.cancel(pi);
            }
            TibyanKeepAliveJobService.cancelPrayerBackup(appCtx);
        } catch (Throwable ignored) {
        }
    }
}
