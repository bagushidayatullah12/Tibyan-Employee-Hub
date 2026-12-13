package id.sch.attibyan.employeehub;

import android.app.ActivityManager;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.os.SystemClock;
import androidx.core.content.ContextCompat;
import java.security.SecureRandom;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ThreadFactory;
import java.util.concurrent.TimeUnit;

public class TibyanPushService extends Service {
    public static final String ACTION_RESTART = "id.sch.attibyan.employeehub.ACTION_RESTART_PUSH_SERVICE";
    public static final String EXTRA_USER_CONTEXT = "extra_user_context_json";
    public static final String EXTRA_RESTART_TOKEN = "extra_restart_token";
    public static final String EXTRA_SELF_TEST_ID = "self_test_id";
    public static final String EXTRA_SELF_TEST_TITLE = "self_test_title";
    public static final String EXTRA_SELF_TEST_BODY = "self_test_body";
    private static final String PREF_KEY_RESTART_TOKEN = "internal_restart_alarm_token_v1";
    private static final String PREF_NEXT_PRIMARY_ALARM_MS = "next_primary_alarm_at_ms_v1";
    private static final String PREF_NEXT_DOZE_BACKUP_MS = "next_doze_backup_at_ms_v1";
    public static final int FOREGROUND_SERVICE_ID = 9901;
    private static volatile String sRestartToken = null;
    private static final long ALARM_INTERVAL_MS = 60_000L;
    private static final long ENSURE_FAST_THROTTLE_MS = 180_000L;
    private static final long SCOPED_POLL_WAKELOCK_MS = 15_000L;
    private static final long DOZE_ALARM_STALE_WINDOW_MS = 12L * 60L * 1000L;
    private static final long POLL_SAFETY_NET_WS_CONNECTED_MS = 180_000L;
    private static final long POLL_FALLBACK_WS_DISCONNECTED_MS = 30_000L;

    private static volatile Network currentActiveNetwork = null;
    private static volatile PowerManager.WakeLock sWakeLock = null;
    private static volatile ConnectivityManager.NetworkCallback sNetworkCallback = null;
    private static volatile ScheduledExecutorService sScheduler = null;
    private static volatile Context sAppContext = null;
    private static volatile TibyanPushService sActiveInstance = null;
    private static volatile boolean sIsForegroundRunning = false;
    private static volatile boolean sIsActivityResumed = false;
    private static volatile boolean sIsActivityVisible = false;
    private static volatile long sLastActivityResumedWallMs = 0L;
    private static volatile long sLastActivityVisibleElapsedMs = 0L;
    private static volatile String sActiveFgsType = "none";
    private static volatile long sNextPrimaryAlarmAtMs = 0L;
    private static volatile long sNextDozeBackupAtMs = 0L;
    private static volatile long sLastFastScheduleCheckMs = 0L;
    private static volatile long sLastSafetyPollMs = 0L;
    private static volatile long sBootOrUnlockWallMs = 0L;
    private static volatile long sLastValidatedNetWakeElapsedMs = 0L;

    private static final Object SCHEDULER_LOCK = new Object();
    private static final Object WAKELOCK_LOCK = new Object();
    private static final Object NETWORK_LOCK = new Object();

    private BroadcastReceiver deviceStateReceiver = null;

    private static final ExecutorService BG_EXECUTOR =
            Executors.newFixedThreadPool(2, new ThreadFactory() {
                @Override
                public Thread newThread(Runnable r) {
                    Thread t = new Thread(r, "tibyan-bg-worker");
                    t.setDaemon(true);
                    return t;
                }
            });

    public static void runInBackground(final Runnable task) {
        if (task == null) return;
        try {
            BG_EXECUTOR.execute(new Runnable() {
                @Override
                public void run() {
                    try {
                        task.run();
                    } catch (Throwable ignored) {
                    }
                }
            });
        } catch (Throwable ignored) {
        }
    }

    public static boolean isForegroundRunning() {
        return sIsForegroundRunning;
    }

    public static String getActiveFgsType() {
        return sActiveFgsType;
    }

    public static void setActivityResumed(boolean resumed) {
        sIsActivityResumed = resumed;
        if (resumed) {
            sLastActivityResumedWallMs = System.currentTimeMillis();
            sIsActivityVisible = true;
            sLastActivityVisibleElapsedMs = SystemClock.elapsedRealtime();
        }
    }

    public static void setActivityVisible(boolean visible) {
        if (visible) {
            sIsActivityVisible = true;
            sLastActivityVisibleElapsedMs = SystemClock.elapsedRealtime();
        } else {
            if (sIsActivityVisible) {
                sLastActivityVisibleElapsedMs = SystemClock.elapsedRealtime();
            }
            sIsActivityVisible = false;
        }
    }

    public static boolean isActivityVisible() {
        return sIsActivityVisible;
    }

    public static boolean isActivityResumed() {
        return sIsActivityResumed;
    }

    public static long getLastActivityResumedWallMs() {
        return sLastActivityResumedWallMs;
    }

    public static void initAppContext(Context context) {
        if (context != null && sAppContext == null) {
            sAppContext = context.getApplicationContext() != null ? context.getApplicationContext() : context;
        }
    }

    private static boolean isProcessEligibleForFgs(Context context) {
        if (context == null) return false;
        try {
            ActivityManager.RunningAppProcessInfo info = new ActivityManager.RunningAppProcessInfo();
            ActivityManager.getMyMemoryState(info);
            return info.importance > 0
                    && info.importance <= ActivityManager.RunningAppProcessInfo.IMPORTANCE_VISIBLE;
        } catch (Throwable ignored) {
            return false;
        }
    }

    public static boolean canStartForegroundServiceSafely(Context context, boolean fromVisibleActivity) {
        return canStartForegroundServiceSafely(context, fromVisibleActivity, false);
    }

    public static boolean canStartForegroundServiceSafely(
            Context context,
            boolean fromVisibleActivity,
            boolean fromBootExemption
    ) {
        if (fromVisibleActivity || sIsActivityVisible || fromBootExemption) {
            return true;
        }
        if (sLastActivityVisibleElapsedMs > 0L
                && (SystemClock.elapsedRealtime() - sLastActivityVisibleElapsedMs) < 4_500L) {
            return true;
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            return true;
        }
        if (isProcessEligibleForFgs(context)) {
            return true;
        }
        return context != null && TibyanBatteryHelper.isIgnoring(context);
    }

    public static void resetPrimaryAlarmState() {
        sNextPrimaryAlarmAtMs = 0L;
        persistAlarmTimestamp(sAppContext, PREF_NEXT_PRIMARY_ALARM_MS, 0L);
    }

    public static void resetDozeBackupState() {
        sNextDozeBackupAtMs = 0L;
        persistAlarmTimestamp(sAppContext, PREF_NEXT_DOZE_BACKUP_MS, 0L);
    }

    private static void hydrateAlarmTimestampsIfNeeded(Context context) {
        if (context == null) return;
        if (sNextPrimaryAlarmAtMs != 0L && sNextDozeBackupAtMs != 0L) return;
        try {
            Context appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;
            SharedPreferences prefs = appCtx.getSharedPreferences(TibyanNotificationHelper.PREFS_NAME, Context.MODE_PRIVATE);
            if (sNextPrimaryAlarmAtMs == 0L) {
                sNextPrimaryAlarmAtMs = prefs.getLong(PREF_NEXT_PRIMARY_ALARM_MS, 0L);
            }
            if (sNextDozeBackupAtMs == 0L) {
                sNextDozeBackupAtMs = prefs.getLong(PREF_NEXT_DOZE_BACKUP_MS, 0L);
            }
        } catch (Throwable ignored) {
        }
    }

    private static void persistAlarmTimestamp(Context context, String key, long valueMs) {
        if (context == null) return;
        try {
            Context appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;
            SharedPreferences prefs = appCtx.getSharedPreferences(TibyanNotificationHelper.PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit().putLong(key, valueMs).apply();
        } catch (Throwable ignored) {
        }
    }

    public static Network getActiveNetwork() {
        return currentActiveNetwork;
    }

    /**
     * Resolves a live, internet-capable Network handle for Android 14-16 socket binding.
     * Prefers validated internet networks (NET_CAPABILITY_VALIDATED) and falls back cleanly
     * to any NET_CAPABILITY_INTERNET network so Wi-Fi/cellular handoffs never stall.
     */
    public static Network getActiveNetwork(Context context) {
        if (context == null) {
            return currentActiveNetwork;
        }
        Context appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;
        registerStaticNetworkCallback(appCtx);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            try {
                ConnectivityManager cm = (ConnectivityManager) appCtx.getSystemService(Context.CONNECTIVITY_SERVICE);
                if (cm != null) {
                    Network active = cm.getActiveNetwork();
                    if (active != null && hasValidatedInternet(cm, active)) {
                        currentActiveNetwork = active;
                        return active;
                    }
                    if (active != null && hasInternetCapability(cm, active)) {
                        currentActiveNetwork = active;
                        return active;
                    }
                    Network cached = currentActiveNetwork;
                    if (cached != null) {
                        if (hasInternetCapability(cm, cached)) {
                            return cached;
                        }
                        currentActiveNetwork = null;
                    }
                    return active;
                }
            } catch (Throwable ignored) {
            }
        }
        return currentActiveNetwork;
    }

    private static boolean hasValidatedInternet(ConnectivityManager cm, Network network) {
        if (cm == null || network == null) return false;
        try {
            NetworkCapabilities caps = cm.getNetworkCapabilities(network);
            return caps != null
                    && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                    && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
        } catch (Throwable ignored) {
            return false;
        }
    }

    private static boolean hasInternetCapability(ConnectivityManager cm, Network network) {
        if (cm == null || network == null) return false;
        try {
            NetworkCapabilities caps = cm.getNetworkCapabilities(network);
            return caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
        } catch (Throwable ignored) {
            return false;
        }
    }

    public static void start(Context context) {
        start(context, null);
    }

    public static void startFromBoot(Context context) {
        sBootOrUnlockWallMs = System.currentTimeMillis();
        startInternal(context, null, true);
    }

    /**
     * Promotes/starts TibyanPushService as a true Android 14-16 remoteMessaging Foreground Service
     * when not already running (idempotent — avoids redundant startForegroundService churn on pause/stop),
     * and falls back cleanly to network-bound JobScheduler + Doze alarms without throwing
     * ForegroundServiceStartNotAllowedException.
     */
    public static void start(Context context, final String jsonContext) {
        startInternal(context, jsonContext, false);
    }

    private static void startInternal(Context context, final String jsonContext, boolean fromBootExemption) {
        if (context == null) return;
        final Context appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;
        sAppContext = appCtx;
        if (jsonContext != null && !jsonContext.isEmpty()) {
            TibyanNotificationHelper.writeUserContext(appCtx, jsonContext);
        }

        // Idempotent guard: if remoteMessaging Foreground Service is already live, avoid redundant
        // startForegroundService() Binder churn and directly ensure daemon + WebSocket are active.
        if (sIsForegroundRunning && sActiveInstance != null) {
            runInBackground(new Runnable() {
                @Override
                public void run() {
                    if (TibyanNotificationHelper.isUserUnlocked(appCtx)
                            && TibyanNotificationHelper.readUserContext(appCtx) != null) {
                        ensureDaemonRunning(appCtx);
                        TibyanKeepAliveJobService.schedule(appCtx);
                        scheduleRestartAlarm(appCtx, ALARM_INTERVAL_MS);
                    }
                }
            });
            return;
        }

        // Dispatch startForegroundService immediately (fast Binder IPC, < 1ms) so foreground Activity
        // or BOOT_COMPLETED calls execute within the Android 12-16 exemption window.
        // Sensitive user_context tokens are persisted via encrypted app-private storage, never passed in Intent extras.
        boolean startedService = false;
        if (canStartForegroundServiceSafely(appCtx, sIsActivityResumed, fromBootExemption)) {
            try {
                Intent intent = new Intent(appCtx, TibyanPushService.class);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    ContextCompat.startForegroundService(appCtx, intent);
                } else {
                    appCtx.startService(intent);
                }
                startedService = true;
            } catch (Throwable ignored) {
                // Android 12-16 (API 31-36) may throw ForegroundServiceStartNotAllowedException if invoked
                // from background while battery optimization is still restricted. Fall back cleanly below.
                startedService = false;
            }
        }

        final boolean fgsStartAttemptedOk = startedService;
        runInBackground(new Runnable() {
            @Override
            public void run() {
                if (!TibyanNotificationHelper.isUserUnlocked(appCtx)) {
                    // Direct Boot BFU: leave promoted FGS standby until ACTION_USER_UNLOCKED arrives.
                    return;
                }
                if (TibyanNotificationHelper.readUserContext(appCtx) == null) {
                    return;
                }
                ensureDaemonRunning(appCtx);
                if (!fgsStartAttemptedOk) {
                    TibyanKeepAliveJobService.scheduleForSwipeRecovery(appCtx);
                    TibyanKeepAliveJobService.schedule(appCtx);
                    TibyanKeepAliveJobService.scheduleExpedited(appCtx);
                    scheduleRestartAlarm(appCtx, ALARM_INTERVAL_MS);
                }
            }
        });
    }

    /**
     * Initializes and keeps the in-process real-time WebSocket wake listener, adaptive polling
     * safety net, and network callback active without holding perpetual wakelocks.
     */
    public static void ensureDaemonRunning(Context context) {
        if (context == null) return;
        Context appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;
        sAppContext = appCtx;
        if (TibyanNotificationHelper.readUserContext(appCtx) == null) {
            return;
        }
        registerStaticNetworkCallback(appCtx);
        TibyanRealtimeWakeClient.ensureConnected(appCtx);
        startStaticPollingLoop(appCtx);
    }

    public static void stopDaemon(Context context) {
        sIsForegroundRunning = false;
        sActiveFgsType = "none";
        TibyanRealtimeWakeClient.stop();
        synchronized (SCHEDULER_LOCK) {
            if (sScheduler != null) {
                sScheduler.shutdownNow();
                sScheduler = null;
            }
        }
        releasePollWakeLock();
        unregisterStaticNetworkCallback(context);
        TibyanNotificationHelper.purgeServiceNotification(context);
    }

    public static String getOrCreateRestartToken(Context context) {
        String cached = sRestartToken;
        if (cached != null && !cached.isEmpty()) {
            return cached;
        }
        if (context == null) return "";
        try {
            Context appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;
            SharedPreferences prefs = appCtx.getSharedPreferences(TibyanNotificationHelper.PREFS_NAME, Context.MODE_PRIVATE);
            String existing = prefs.getString(PREF_KEY_RESTART_TOKEN, null);
            if (existing != null && existing.length() >= 32) {
                sRestartToken = existing;
                return existing;
            }
            byte[] bytes = new byte[16];
            new SecureRandom().nextBytes(bytes);
            StringBuilder hex = new StringBuilder(32);
            for (byte b : bytes) {
                hex.append(String.format(java.util.Locale.US, "%02x", b));
            }
            String generated = hex.toString();
            prefs.edit().putString(PREF_KEY_RESTART_TOKEN, generated).apply();
            sRestartToken = generated;
            return generated;
        } catch (Throwable ignored) {
            return "";
        }
    }

    public static boolean isValidRestartToken(Context context, Intent intent) {
        if (context == null || intent == null) return false;
        String expected = getOrCreateRestartToken(context);
        String provided = intent.getStringExtra(EXTRA_RESTART_TOKEN);
        if (expected.isEmpty() || provided == null || expected.length() != provided.length()) {
            return false;
        }
        int diff = 0;
        for (int i = 0; i < expected.length(); i++) {
            diff |= expected.charAt(i) ^ provided.charAt(i);
        }
        return diff == 0;
    }

    /**
     * Schedules a Doze-resilient wakeup alarm to TibyanBootReceiver without cancelling/resetting
     * an already-pending OS alarm that is waiting for Android 16's Doze window.
     */
    public static void scheduleRestartAlarm(Context context, long delayMs) {
        if (context == null) return;
        sAppContext = context.getApplicationContext() != null ? context.getApplicationContext() : context;
        hydrateAlarmTimestampsIfNeeded(sAppContext);
        try {
            AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;
            Intent intent = new Intent(context, TibyanBootReceiver.class)
                    .setAction(ACTION_RESTART)
                    .putExtra(EXTRA_RESTART_TOKEN, getOrCreateRestartToken(context))
                    .addFlags(Intent.FLAG_RECEIVER_FOREGROUND);
            int immutableFlag = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0;
            int flags = PendingIntent.FLAG_UPDATE_CURRENT | immutableFlag;
            long now = System.currentTimeMillis();
            long safeDelayMs = Math.max(15_000L, delayMs);
            long triggerAt = now + safeDelayMs;

            PendingIntent existingPrimaryPi = PendingIntent.getBroadcast(
                    context,
                    7701,
                    intent,
                    PendingIntent.FLAG_NO_CREATE | immutableFlag
            );
            // Never overwrite a live pending alarm awaiting Android 16's Doze allow-while-idle window;
            // only reschedule when absent, explicitly reset by TibyanBootReceiver, or truly stale (> 12 min overdue).
            boolean primaryNeedsSchedule =
                    existingPrimaryPi == null
                            || sNextPrimaryAlarmAtMs == 0L
                            || (now - sNextPrimaryAlarmAtMs) >= DOZE_ALARM_STALE_WINDOW_MS;
            if (primaryNeedsSchedule) {
                PendingIntent pi = PendingIntent.getBroadcast(context, 7701, intent, flags);
                sNextPrimaryAlarmAtMs = triggerAt;
                persistAlarmTimestamp(sAppContext, PREF_NEXT_PRIMARY_ALARM_MS, triggerAt);

                boolean canExact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms();
                boolean isLongOrIgnoring = safeDelayMs >= 15L * 60L * 1000L || TibyanBatteryHelper.isIgnoring(context);
                if (canExact) {
                    try {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                            am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi);
                        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.KITKAT) {
                            am.setExact(AlarmManager.RTC_WAKEUP, triggerAt, pi);
                        } else {
                            am.set(AlarmManager.RTC_WAKEUP, triggerAt, pi);
                        }
                    } catch (SecurityException ignored) {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi);
                        } else {
                            am.set(AlarmManager.RTC_WAKEUP, triggerAt, pi);
                        }
                    }
                } else if (isLongOrIgnoring || Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi);
                } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.KITKAT) {
                    am.setWindow(AlarmManager.RTC_WAKEUP, triggerAt, 5_000L, pi);
                } else {
                    am.set(AlarmManager.RTC_WAKEUP, triggerAt, pi);
                }
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                PendingIntent existingDozePi = PendingIntent.getBroadcast(
                        context,
                        7705,
                        intent,
                        PendingIntent.FLAG_NO_CREATE | immutableFlag
                );
                boolean dozeBackupNeedsSchedule =
                        existingDozePi == null
                                || sNextDozeBackupAtMs == 0L
                                || (now - sNextDozeBackupAtMs) >= DOZE_ALARM_STALE_WINDOW_MS;
                if (dozeBackupNeedsSchedule) {
                    PendingIntent dozePi = PendingIntent.getBroadcast(context, 7705, intent, flags);
                    long backupTriggerAt = now + 90_000L;
                    sNextDozeBackupAtMs = backupTriggerAt;
                    persistAlarmTimestamp(sAppContext, PREF_NEXT_DOZE_BACKUP_MS, backupTriggerAt);
                    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, backupTriggerAt, dozePi);
                }
            }
        } catch (Throwable ignored) {
        }
    }

    /**
     * Schedules an OS-level delayed self-test alarm (requestCode 7709) so a 10-second closed-app /
     * swiped-away push verification test fires reliably even if the WebView is destroyed at second 1.
     */
    public static void scheduleDelayedSelfTestAlarm(
            Context context,
            int delaySeconds,
            String title,
            String body
    ) {
        if (context == null) return;
        Context appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;
        sAppContext = appCtx;
        try {
            AlarmManager am = (AlarmManager) appCtx.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;
            int clampedSec = Math.max(3, Math.min(delaySeconds, 60));
            long triggerAt = System.currentTimeMillis() + (clampedSec * 1000L);
            String safeTitle = (title != null && !title.trim().isEmpty())
                    ? title.trim()
                    : "Uji Pop-up Push: Tibyan Employee Hub";
            String safeBody = (body != null && !body.trim().isEmpty())
                    ? body.trim()
                    : "Alhamdulillah! Push notification latar belakang Android APK berhasil muncul saat aplikasi ditutup.";
            String testId = "native-self-test-" + System.currentTimeMillis();

            Intent intent = new Intent(appCtx, TibyanBootReceiver.class)
                    .setAction(ACTION_RESTART)
                    .putExtra(EXTRA_RESTART_TOKEN, getOrCreateRestartToken(appCtx))
                    .putExtra(EXTRA_SELF_TEST_ID, testId)
                    .putExtra(EXTRA_SELF_TEST_TITLE, safeTitle)
                    .putExtra(EXTRA_SELF_TEST_BODY, safeBody)
                    .addFlags(Intent.FLAG_RECEIVER_FOREGROUND);
            int immutableFlag = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0;
            PendingIntent pi = PendingIntent.getBroadcast(
                    appCtx,
                    7709,
                    intent,
                    PendingIntent.FLAG_UPDATE_CURRENT | immutableFlag
            );

            boolean canExact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms();
            if (canExact) {
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                        am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi);
                    } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.KITKAT) {
                        am.setExact(AlarmManager.RTC_WAKEUP, triggerAt, pi);
                    } else {
                        am.set(AlarmManager.RTC_WAKEUP, triggerAt, pi);
                    }
                } catch (SecurityException ignored) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi);
                    } else {
                        am.set(AlarmManager.RTC_WAKEUP, triggerAt, pi);
                    }
                }
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi);
            } else {
                am.set(AlarmManager.RTC_WAKEUP, triggerAt, pi);
            }

            TibyanKeepAliveJobService.scheduleFast(appCtx, Math.max(15_000L, clampedSec * 1000L));
        } catch (Throwable ignored) {
        }
    }

    /** Retained for backward compatibility without disturbing active Foreground Service notification. */
    public static void updateSyncStatus(Context context, String lastSyncTime, boolean success) {
        // No-op while active FGS notification manages quiet IMPORTANCE_MIN status.
    }

    /** Acquires a brief scoped CPU wakelock for the duration of a single poll (always pair with releasePollWakeLock). */
    public static void acquirePollWakeLock(Context context, long timeoutMs) {
        if (context == null) return;
        synchronized (WAKELOCK_LOCK) {
            try {
                if (sWakeLock == null) {
                    PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
                    if (pm != null) {
                        sWakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "tibyan:push_poll_lock");
                        sWakeLock.setReferenceCounted(false);
                    }
                }
                if (sWakeLock != null) {
                    long clampedMs = Math.min(Math.max(timeoutMs, 5_000L), 25_000L);
                    sWakeLock.acquire(clampedMs);
                }
            } catch (Throwable ignored) {
            }
        }
    }

    public static void releasePollWakeLock() {
        synchronized (WAKELOCK_LOCK) {
            try {
                if (sWakeLock != null && sWakeLock.isHeld()) {
                    sWakeLock.release();
                }
            } catch (Throwable ignored) {
            }
        }
    }

    private static void registerStaticNetworkCallback(final Context context) {
        synchronized (NETWORK_LOCK) {
            try {
                final Context appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;
                ConnectivityManager cm = (ConnectivityManager) appCtx.getSystemService(Context.CONNECTIVITY_SERVICE);
                if (cm == null) return;

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    Network active = cm.getActiveNetwork();
                    if (active != null && hasInternetCapability(cm, active)) {
                        currentActiveNetwork = active;
                    }
                }

                if (sNetworkCallback == null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                    sNetworkCallback = new ConnectivityManager.NetworkCallback() {
                        @Override
                        public void onAvailable(Network network) {
                            currentActiveNetwork = network;
                            if (TibyanNotificationHelper.isUserUnlocked(appCtx)
                                    && TibyanNotificationHelper.readUserContext(appCtx) != null) {
                                TibyanRealtimeWakeClient.onNetworkAvailable(appCtx, network);
                                spawnPollThread(appCtx, network);
                            }
                        }

                        @Override
                        public void onCapabilitiesChanged(Network network, NetworkCapabilities networkCapabilities) {
                            if (networkCapabilities != null
                                    && networkCapabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                                    && networkCapabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)) {
                                currentActiveNetwork = network;
                                if (TibyanNotificationHelper.isUserUnlocked(appCtx)
                                        && TibyanNotificationHelper.readUserContext(appCtx) != null) {
                                    boolean needsBootCatchUp =
                                            sBootOrUnlockWallMs > 0L
                                                    && !TibyanNotificationPoller.hasSucceededSince(sBootOrUnlockWallMs);
                                    boolean wsDisconnected = !TibyanRealtimeWakeClient.isConnected();
                                    long nowElapsed = SystemClock.elapsedRealtime();
                                    if ((wsDisconnected || needsBootCatchUp)
                                            && (nowElapsed - sLastValidatedNetWakeElapsedMs >= 5_000L)) {
                                        sLastValidatedNetWakeElapsedMs = nowElapsed;
                                        TibyanRealtimeWakeClient.onNetworkAvailable(appCtx, network);
                                        spawnPollThread(appCtx, network);
                                    }
                                }
                            }
                        }

                        @Override
                        public void onLost(Network network) {
                            if (currentActiveNetwork == network) {
                                currentActiveNetwork = null;
                            }
                        }
                    };
                    cm.registerDefaultNetworkCallback(sNetworkCallback);
                } else if (sNetworkCallback == null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    sNetworkCallback = new ConnectivityManager.NetworkCallback() {
                        @Override
                        public void onAvailable(Network network) {
                            currentActiveNetwork = network;
                            if (TibyanNotificationHelper.readUserContext(appCtx) != null) {
                                TibyanRealtimeWakeClient.onNetworkAvailable(appCtx, network);
                            }
                        }

                        @Override
                        public void onLost(Network network) {
                            if (currentActiveNetwork == network) {
                                currentActiveNetwork = null;
                            }
                        }
                    };
                    NetworkRequest request = new NetworkRequest.Builder()
                            .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                            .build();
                    cm.registerNetworkCallback(request, sNetworkCallback);
                }
            } catch (Throwable ignored) {
            }
        }
    }

    private static void unregisterStaticNetworkCallback(Context context) {
        synchronized (NETWORK_LOCK) {
            try {
                if (sNetworkCallback != null && context != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    ConnectivityManager cm = (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
                    if (cm != null) {
                        cm.unregisterNetworkCallback(sNetworkCallback);
                    }
                    sNetworkCallback = null;
                }
            } catch (Throwable ignored) {
            }
        }
    }

    private static void startStaticPollingLoop(final Context appCtx) {
        synchronized (SCHEDULER_LOCK) {
            if (sScheduler == null || sScheduler.isShutdown()) {
                sScheduler = Executors.newScheduledThreadPool(2, new ThreadFactory() {
                    @Override
                    public Thread newThread(Runnable r) {
                        Thread t = new Thread(r, "tibyan-poll-sched");
                        t.setDaemon(true);
                        return t;
                    }
                });
                sScheduler.scheduleWithFixedDelay(new Runnable() {
                    @Override
                    public void run() {
                        try {
                            if (TibyanNotificationHelper.readUserContext(appCtx) == null) {
                                return;
                            }
                            long nowElapsed = SystemClock.elapsedRealtime();
                            boolean wsConnected = TibyanRealtimeWakeClient.isConnected();
                            // When real-time WebSocket is connected (delivering instant <500ms wakeups),
                            // run a low-cost safety-net poll every 3 minutes (cuts Egress & Log Ingestion by >97%).
                            // When WebSocket is disconnected, poll every 30s and proactively reconnect.
                            if (!wsConnected) {
                                TibyanRealtimeWakeClient.ensureConnected(appCtx);
                            } else {
                                TibyanRealtimeWakeClient.verifyLivenessOrReconnect(appCtx);
                            }
                            long requiredPollGapMs = wsConnected
                                    ? POLL_SAFETY_NET_WS_CONNECTED_MS
                                    : POLL_FALLBACK_WS_DISCONNECTED_MS;
                            if (sLastSafetyPollMs == 0L || (nowElapsed - sLastSafetyPollMs >= requiredPollGapMs)) {
                                sLastSafetyPollMs = nowElapsed;
                                acquirePollWakeLock(appCtx, SCOPED_POLL_WAKELOCK_MS);
                                try {
                                    TibyanNotificationPoller.pollOnce(appCtx);
                                    TibyanPrayerScheduler.checkDuePrayersAndNotify(appCtx);
                                } finally {
                                    releasePollWakeLock();
                                }
                            }
                            if (sLastFastScheduleCheckMs == 0L || (nowElapsed - sLastFastScheduleCheckMs >= ENSURE_FAST_THROTTLE_MS)) {
                                sLastFastScheduleCheckMs = nowElapsed;
                                long nextJobDelay = sIsForegroundRunning ? 300_000L : 45_000L;
                                TibyanKeepAliveJobService.ensureFastScheduled(appCtx, nextJobDelay);
                                scheduleRestartAlarm(appCtx, sIsForegroundRunning ? 180_000L : ALARM_INTERVAL_MS);
                            }
                        } catch (Throwable ignored) {
                        }
                    }
                }, 2, 15, TimeUnit.SECONDS);
            }
        }
    }

    public static void spawnPollThread(final Context appCtx) {
        spawnPollThread(appCtx, null);
    }

    public static void spawnPollThread(final Context appCtx, final Network preferredNetwork) {
        if (appCtx == null) return;
        Thread t = new Thread(new Runnable() {
            @Override
            public void run() {
                acquirePollWakeLock(appCtx, SCOPED_POLL_WAKELOCK_MS);
                try {
                    TibyanNotificationPoller.pollOnce(appCtx, preferredNetwork, true);
                    TibyanPrayerScheduler.checkDuePrayersAndNotify(appCtx);
                } catch (Throwable ignored) {
                } finally {
                    releasePollWakeLock();
                }
            }
        }, "tibyan-poll-worker");
        t.setDaemon(true);
        t.start();
    }

    /**
     * Promotes this Service into a real Android 14-16 Foreground Service using remoteMessaging
     * (no 6-hour rolling cap on Android 15/16) so the OS does not freeze the process or block
     * eBPF background sockets while the app sits in Recent Apps or while the screen is locked.
     */
    private boolean promoteToForeground() {
        final Context appCtx = getApplicationContext();
        try {
            Notification fgNotif = TibyanNotificationHelper.buildForegroundServiceNotification(appCtx);
            if (Build.VERSION.SDK_INT >= 35) {
                try {
                    startForeground(
                            FOREGROUND_SERVICE_ID,
                            fgNotif,
                            ServiceInfo.FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING
                    );
                    sActiveFgsType = "remoteMessaging";
                } catch (SecurityException | IllegalArgumentException deniedErr) {
                    sIsForegroundRunning = false;
                    sActiveFgsType = "denied";
                    return false;
                }
            } else if (Build.VERSION.SDK_INT >= 34) {
                try {
                    startForeground(
                            FOREGROUND_SERVICE_ID,
                            fgNotif,
                            ServiceInfo.FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING
                    );
                    sActiveFgsType = "remoteMessaging";
                } catch (SecurityException | IllegalArgumentException fallbackErr) {
                    startForeground(
                            FOREGROUND_SERVICE_ID,
                            fgNotif,
                            ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
                    );
                    sActiveFgsType = "dataSync";
                }
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(
                        FOREGROUND_SERVICE_ID,
                        fgNotif,
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
                );
                sActiveFgsType = "dataSync";
            } else {
                startForeground(FOREGROUND_SERVICE_ID, fgNotif);
                sActiveFgsType = "legacy";
            }
            sIsForegroundRunning = true;
            return true;
        } catch (Throwable ignored) {
            sIsForegroundRunning = false;
            sActiveFgsType = "failed";
            return false;
        }
    }

    private void stopForegroundCompat() {
        sIsForegroundRunning = false;
        sActiveFgsType = "none";
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                stopForeground(STOP_FOREGROUND_REMOVE);
            } else {
                //noinspection deprecation
                stopForeground(true);
            }
        } catch (Throwable ignored) {
        }
    }

    private void registerDeviceStateReceiver() {
        if (deviceStateReceiver != null) return;
        try {
            final Context appCtx = getApplicationContext();
            deviceStateReceiver = new BroadcastReceiver() {
                @Override
                public void onReceive(Context context, Intent intent) {
                    if (intent == null) {
                        return;
                    }
                    final String action = intent.getAction();
                    if (Intent.ACTION_SHUTDOWN.equals(action)
                            || "android.intent.action.QUICKBOOT_POWEROFF".equals(action)) {
                        initAppContext(appCtx);
                        resetPrimaryAlarmState();
                        resetDozeBackupState();
                        boolean hasSession = TibyanNotificationHelper.hasDeviceProtectedSessionFlag(appCtx)
                                || (TibyanNotificationHelper.isUserUnlocked(appCtx)
                                && TibyanNotificationHelper.readUserContext(appCtx) != null);
                        if (hasSession) {
                            TibyanKeepAliveJobService.scheduleForBootRecovery(appCtx);
                        }
                        return;
                    }
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N
                            && Intent.ACTION_USER_UNLOCKED.equals(action)) {
                        runInBackground(new Runnable() {
                            @Override
                            public void run() {
                                sBootOrUnlockWallMs = System.currentTimeMillis();
                                TibyanNotificationHelper.recordBootRecoveryTimestamp(appCtx);
                                if (TibyanNotificationHelper.readUserContext(appCtx) == null) {
                                    stopForegroundCompat();
                                    stopSelf();
                                    return;
                                }
                                initAppContext(appCtx);
                                resetPrimaryAlarmState();
                                resetDozeBackupState();
                                ensureDaemonRunning(appCtx);
                                spawnPollThread(appCtx);
                                TibyanPrayerScheduler.checkDuePrayersAndNotify(appCtx);
                                TibyanPrayerScheduler.scheduleNextPrayerAlarm(appCtx);
                                TibyanKeepAliveJobService.schedule(appCtx);
                                TibyanKeepAliveJobService.scheduleExpedited(appCtx);
                                scheduleRestartAlarm(appCtx, ALARM_INTERVAL_MS);
                            }
                        });
                        return;
                    }
                    if (!TibyanNotificationHelper.isUserUnlocked(appCtx)
                            || TibyanNotificationHelper.readUserContext(appCtx) == null) {
                        return;
                    }
                    ensureDaemonRunning(appCtx);
                    TibyanRealtimeWakeClient.verifyLivenessOrReconnect(appCtx);
                    spawnPollThread(appCtx);
                }
            };
            IntentFilter filter = new IntentFilter();
            filter.addAction(Intent.ACTION_SCREEN_ON);
            filter.addAction(Intent.ACTION_USER_PRESENT);
            filter.addAction(Intent.ACTION_SHUTDOWN);
            filter.addAction("android.intent.action.QUICKBOOT_POWEROFF");
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                filter.addAction(Intent.ACTION_USER_UNLOCKED);
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                filter.addAction(PowerManager.ACTION_DEVICE_IDLE_MODE_CHANGED);
            }
            if (Build.VERSION.SDK_INT >= 33) {
                registerReceiver(deviceStateReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
            } else {
                registerReceiver(deviceStateReceiver, filter);
            }
        } catch (Throwable ignored) {
            deviceStateReceiver = null;
        }
    }

    private void unregisterDeviceStateReceiver() {
        if (deviceStateReceiver != null) {
            try {
                unregisterReceiver(deviceStateReceiver);
            } catch (Throwable ignored) {
            }
            deviceStateReceiver = null;
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        final Context appCtx = getApplicationContext();
        sAppContext = appCtx;
        sActiveInstance = this;
        // Must call startForeground() synchronously in onCreate/onStartCommand to satisfy Android 12-16
        // 5-second ForegroundServiceDidNotStartInTimeException contract.
        final boolean promoted = promoteToForeground();
        if (!promoted) {
            runInBackground(new Runnable() {
                @Override
                public void run() {
                    boolean hasSession = !TibyanNotificationHelper.isUserUnlocked(appCtx)
                            ? TibyanNotificationHelper.hasDeviceProtectedSessionFlag(appCtx)
                            : TibyanNotificationHelper.readUserContext(appCtx) != null;
                    if (hasSession) {
                        TibyanKeepAliveJobService.scheduleForSwipeRecovery(appCtx);
                        TibyanKeepAliveJobService.schedule(appCtx);
                        scheduleRestartAlarm(appCtx, ALARM_INTERVAL_MS);
                    }
                }
            });
            stopSelf();
            return;
        }
        registerDeviceStateReceiver();
        runInBackground(new Runnable() {
            @Override
            public void run() {
                if (!TibyanNotificationHelper.isUserUnlocked(appCtx)) {
                    if (!TibyanNotificationHelper.hasDeviceProtectedSessionFlag(appCtx)) {
                        stopForegroundCompat();
                        stopSelf();
                    }
                    return;
                }
                if (TibyanNotificationHelper.readUserContext(appCtx) == null) {
                    stopForegroundCompat();
                    stopSelf();
                    return;
                }
                ensureDaemonRunning(appCtx);
                TibyanKeepAliveJobService.schedule(appCtx);
                scheduleRestartAlarm(appCtx, ALARM_INTERVAL_MS);
            }
        });
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        final Context appCtx = getApplicationContext();
        sAppContext = appCtx;
        sActiveInstance = this;
        final String extraCtx = intent != null ? intent.getStringExtra(EXTRA_USER_CONTEXT) : null;
        if (extraCtx != null && !extraCtx.isEmpty()) {
            TibyanNotificationHelper.writeUserContext(appCtx, extraCtx);
        }
        final boolean promoted = promoteToForeground();
        if (!promoted) {
            runInBackground(new Runnable() {
                @Override
                public void run() {
                    boolean hasSession = !TibyanNotificationHelper.isUserUnlocked(appCtx)
                            ? TibyanNotificationHelper.hasDeviceProtectedSessionFlag(appCtx)
                            : TibyanNotificationHelper.readUserContext(appCtx) != null;
                    if (hasSession) {
                        TibyanKeepAliveJobService.scheduleForSwipeRecovery(appCtx);
                        TibyanKeepAliveJobService.schedule(appCtx);
                        scheduleRestartAlarm(appCtx, ALARM_INTERVAL_MS);
                    }
                }
            });
            stopSelf(startId);
            return START_NOT_STICKY;
        }
        runInBackground(new Runnable() {
            @Override
            public void run() {
                if (!TibyanNotificationHelper.isUserUnlocked(appCtx)) {
                    if (!TibyanNotificationHelper.hasDeviceProtectedSessionFlag(appCtx)) {
                        stopForegroundCompat();
                        stopSelf(startId);
                    }
                    return;
                }
                if (TibyanNotificationHelper.readUserContext(appCtx) == null) {
                    stopForegroundCompat();
                    stopSelf(startId);
                    return;
                }
                ensureDaemonRunning(appCtx);
                spawnPollThread(appCtx);
                TibyanKeepAliveJobService.schedule(appCtx);
                scheduleRestartAlarm(appCtx, ALARM_INTERVAL_MS);
            }
        });
        return START_STICKY;
    }

    /** Mandatory Android 14+ timeout hook to stop cleanly without RemoteServiceException. */
    @Override
    public void onTimeout(int startId) {
        handleForegroundTimeout(startId);
    }

    /** Mandatory Android 15/16 (API 35-36) typed timeout hook. */
    @Override
    public void onTimeout(int startId, int fgsType) {
        handleForegroundTimeout(startId);
    }

    private void handleForegroundTimeout(int startId) {
        final Context appCtx = getApplicationContext();
        sIsForegroundRunning = false;
        sActiveFgsType = "timeout";
        resetPrimaryAlarmState();
        resetDozeBackupState();
        boolean hasSession = !TibyanNotificationHelper.isUserUnlocked(appCtx)
                ? TibyanNotificationHelper.hasDeviceProtectedSessionFlag(appCtx)
                : TibyanNotificationHelper.readUserContext(appCtx) != null;
        if (hasSession) {
            TibyanKeepAliveJobService.scheduleForSwipeRecovery(appCtx);
            TibyanKeepAliveJobService.schedule(appCtx);
            TibyanKeepAliveJobService.scheduleExpedited(appCtx);
            scheduleRestartAlarm(appCtx, ALARM_INTERVAL_MS);
        }
        stopForegroundCompat();
        stopSelf(startId);
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        final Context appCtx = getApplicationContext();
        sAppContext = appCtx;
        // Execute fast Binder IPC SYNCHRONOUSLY before super.onTaskRemoved() returns so aggressive OEMs
        // sending SIGKILL on swipe-away cannot race past expedited JobScheduler + AlarmManager registration.
        final boolean isUnlocked = TibyanNotificationHelper.isUserUnlocked(appCtx);
        boolean hasSession = isUnlocked
                ? TibyanNotificationHelper.readUserContext(appCtx) != null
                : TibyanNotificationHelper.hasDeviceProtectedSessionFlag(appCtx);
        if (hasSession) {
            acquirePollWakeLock(appCtx, SCOPED_POLL_WAKELOCK_MS);
            resetPrimaryAlarmState();
            resetDozeBackupState();
            // Arm expedited + fast 15s + watchdog 45s recovery UNCONDITIONALLY (even while sIsForegroundRunning == true!)
            TibyanKeepAliveJobService.scheduleForSwipeRecovery(appCtx);
            TibyanKeepAliveJobService.schedule(appCtx);
            scheduleRestartAlarm(appCtx, 15_000L);
            if (isUnlocked) {
                runInBackground(new Runnable() {
                    @Override
                    public void run() {
                        try {
                            ensureDaemonRunning(appCtx);
                            spawnPollThread(appCtx);
                        } finally {
                            releasePollWakeLock();
                        }
                    }
                });
            } else {
                releasePollWakeLock();
            }
        }
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        final Context appCtx = getApplicationContext();
        sIsForegroundRunning = false;
        sActiveInstance = null;
        sActiveFgsType = "none";
        unregisterDeviceStateReceiver();
        TibyanRealtimeWakeClient.stop();
        boolean hasSession = TibyanNotificationHelper.isUserUnlocked(appCtx)
                ? TibyanNotificationHelper.readUserContext(appCtx) != null
                : TibyanNotificationHelper.hasDeviceProtectedSessionFlag(appCtx);
        if (hasSession) {
            acquirePollWakeLock(appCtx, SCOPED_POLL_WAKELOCK_MS);
            resetPrimaryAlarmState();
            resetDozeBackupState();
            TibyanKeepAliveJobService.scheduleForSwipeRecovery(appCtx);
            TibyanKeepAliveJobService.schedule(appCtx);
            scheduleRestartAlarm(appCtx, 15_000L);
            releasePollWakeLock();
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
