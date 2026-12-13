package id.sch.attibyan.employeehub;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.net.Network;
import android.os.Build;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * OS-level JobScheduler watchdog managed by system_server for Android 14-16 (API 34-36).
 * - JOB_ID_FAST (7702): Network-required one-shot job (NETWORK_TYPE_ANY, NO overrideDeadline)
 *   so Android 14-16 eBPF UID firewall ALWAYS grants an authorized params.getNetwork() handle.
 * - JOB_ID_PERSISTED (7703): Persisted 15-min periodic job across device reboots.
 * - JOB_ID_PRAYER_BACKUP (7704): Offline Doze-backup job (NETWORK_TYPE_NONE) for 5-time prayers.
 * - JOB_ID_WATCHDOG (7706): Secondary staggered network job for continuous hand-off without quota burn.
 * - JOB_ID_EXPEDITED (7707): API 31+ (Android 12-16) expedited job bypassing Doze/App Standby when FGS is down.
 */
public class TibyanKeepAliveJobService extends JobService {
    private static final int JOB_ID_FAST = 7702;
    private static final int JOB_ID_PERSISTED = 7703;
    private static final int JOB_ID_PRAYER_BACKUP = 7704;
    private static final int JOB_ID_WATCHDOG = 7706;
    public static final int JOB_ID_EXPEDITED = 7707;
    private static final int JOB_ID_MEDIUM = 7708;

    private static final long FAST_DELAY_WITH_FGS_MS = 300_000L;
    private static final long WATCHDOG_DELAY_WITH_FGS_MS = 600_000L;
    private static final long MEDIUM_DELAY_WITH_FGS_MS = 900_000L;
    private static final long FAST_DELAY_NO_FGS_MS = 20_000L;
    private static final long WATCHDOG_DELAY_NO_FGS_MS = 60_000L;
    private static final long MEDIUM_DELAY_NO_FGS_MS = 180_000L;

    private static final AtomicBoolean IS_JOB_POLLING = new AtomicBoolean(false);

    public static void schedule(Context context) {
        boolean fgRunning = TibyanPushService.isForegroundRunning();
        scheduleFast(context, fgRunning ? FAST_DELAY_WITH_FGS_MS : 15_000L);
        scheduleWatchdog(context, fgRunning ? WATCHDOG_DELAY_WITH_FGS_MS : 45_000L);
        scheduleMedium(context, fgRunning ? MEDIUM_DELAY_WITH_FGS_MS : MEDIUM_DELAY_NO_FGS_MS);
        if (!fgRunning) {
            scheduleExpedited(context);
        }
        schedulePersisted(context);
    }

    /**
     * Unconditionally arms immediate post-swipe-away recovery (Expedited + Fast 15s + Watchdog 45s + Medium 180s + Persisted)
     * even when called inside onTaskRemoved() while sIsForegroundRunning is still true before OEM SIGKILL.
     */
    public static void scheduleForSwipeRecovery(Context context) {
        if (context == null) return;
        scheduleExpedited(context);
        scheduleFast(context, 15_000L);
        scheduleWatchdog(context, 45_000L);
        scheduleMedium(context, MEDIUM_DELAY_NO_FGS_MS);
        schedulePersisted(context);
    }

    /**
     * Persists BOOT/SHUTDOWN recovery network jobs so Android's system_server automatically
     * resumes push synchronization as soon as network connectivity stabilizes after device reboot.
     */
    public static void scheduleForBootRecovery(Context context) {
        if (context == null) return;
        scheduleFast(context, 15_000L);
        scheduleWatchdog(context, 45_000L);
        scheduleMedium(context, MEDIUM_DELAY_NO_FGS_MS);
        schedulePersisted(context);
    }

    public static void scheduleExpedited(Context context) {
        if (context == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return;
        try {
            JobScheduler js = (JobScheduler) context.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            if (js == null) return;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && js.getPendingJob(JOB_ID_EXPEDITED) != null) {
                return;
            }
            ComponentName cn = new ComponentName(context, TibyanKeepAliveJobService.class);
            JobInfo expInfo = new JobInfo.Builder(JOB_ID_EXPEDITED, cn)
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                    .setExpedited(true)
                    .build();
            int result = js.schedule(expInfo);
            if (result != JobScheduler.RESULT_SUCCESS) {
                scheduleFast(context, 15_000L);
            }
        } catch (Throwable ignored) {
            scheduleFast(context, 15_000L);
        }
    }

    public static void ensureFastScheduled(Context context, long delayMs) {
        try {
            JobScheduler js = (JobScheduler) context.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            if (js == null) return;
            boolean hasFast = false;
            boolean hasWatchdog = false;
            boolean hasMedium = false;
            for (JobInfo j : js.getAllPendingJobs()) {
                if (j.getId() == JOB_ID_FAST) {
                    hasFast = true;
                } else if (j.getId() == JOB_ID_WATCHDOG) {
                    hasWatchdog = true;
                } else if (j.getId() == JOB_ID_MEDIUM) {
                    hasMedium = true;
                }
            }
            long safeFastDelay = Math.max(15_000L, delayMs);
            if (!hasFast) {
                scheduleFast(context, safeFastDelay);
            }
            if (!hasWatchdog) {
                scheduleWatchdog(context, Math.max(45_000L, safeFastDelay * 2L));
            }
            if (!hasMedium) {
                scheduleMedium(context, Math.max(180_000L, safeFastDelay * 3L));
            }
        } catch (Exception ignored) {
        }
    }

    public static void scheduleFast(Context context, long delayMs) {
        try {
            JobScheduler js = (JobScheduler) context.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            if (js == null) return;
            ComponentName cn = new ComponentName(context, TibyanKeepAliveJobService.class);
            // Intentionally omit setOverrideDeadline() so Android 14-16 NEVER executes this job
            // offline without an eBPF-authorized params.getNetwork() grant.
            JobInfo fastInfo = new JobInfo.Builder(JOB_ID_FAST, cn)
                    .setMinimumLatency(Math.max(15_000L, delayMs))
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                    .setPersisted(true)
                    .build();
            js.schedule(fastInfo);
        } catch (Exception ignored) {
        }
    }

    public static void scheduleWatchdog(Context context, long delayMs) {
        try {
            JobScheduler js = (JobScheduler) context.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            if (js == null) return;
            ComponentName cn = new ComponentName(context, TibyanKeepAliveJobService.class);
            // Intentionally omit setOverrideDeadline() to preserve strict NETWORK_TYPE_ANY eBPF grant.
            JobInfo watchdogInfo = new JobInfo.Builder(JOB_ID_WATCHDOG, cn)
                    .setMinimumLatency(Math.max(30_000L, delayMs))
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                    .setPersisted(true)
                    .build();
            js.schedule(watchdogInfo);
        } catch (Exception ignored) {
        }
    }

    public static void scheduleMedium(Context context, long delayMs) {
        try {
            JobScheduler js = (JobScheduler) context.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            if (js == null) return;
            ComponentName cn = new ComponentName(context, TibyanKeepAliveJobService.class);
            JobInfo mediumInfo = new JobInfo.Builder(JOB_ID_MEDIUM, cn)
                    .setMinimumLatency(Math.max(90_000L, delayMs))
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                    .setPersisted(true)
                    .build();
            js.schedule(mediumInfo);
        } catch (Exception ignored) {
        }
    }

    private static void schedulePersisted(Context context) {
        try {
            JobScheduler js = (JobScheduler) context.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            if (js == null) return;
            for (JobInfo j : js.getAllPendingJobs()) {
                if (j.getId() == JOB_ID_PERSISTED) return;
            }
            ComponentName cn = new ComponentName(context, TibyanKeepAliveJobService.class);
            JobInfo persistedInfo = new JobInfo.Builder(JOB_ID_PERSISTED, cn)
                    .setPeriodic(15 * 60 * 1000L)
                    .setPersisted(true)
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                    .build();
            js.schedule(persistedInfo);
        } catch (Exception ignored) {
        }
    }

    public static void schedulePrayerBackup(Context context, long delayMs) {
        if (context == null) return;
        try {
            JobScheduler js = (JobScheduler) context.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            if (js == null) return;
            ComponentName cn = new ComponentName(context, TibyanKeepAliveJobService.class);
            long minLatency = Math.max(5000L, delayMs);
            long deadline = Math.max(15000L, minLatency + 60_000L);
            JobInfo prayerBackupInfo = new JobInfo.Builder(JOB_ID_PRAYER_BACKUP, cn)
                    .setMinimumLatency(minLatency)
                    .setOverrideDeadline(deadline)
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_NONE)
                    .setPersisted(true)
                    .build();
            js.schedule(prayerBackupInfo);
        } catch (Exception ignored) {
        }
    }

    public static void cancelPrayerBackup(Context context) {
        if (context == null) return;
        try {
            JobScheduler js = (JobScheduler) context.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            if (js != null) {
                js.cancel(JOB_ID_PRAYER_BACKUP);
            }
        } catch (Exception ignored) {
        }
    }

    public static void cancel(Context context) {
        try {
            JobScheduler js = (JobScheduler) context.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            if (js != null) {
                js.cancel(JOB_ID_FAST);
                js.cancel(JOB_ID_PERSISTED);
                js.cancel(JOB_ID_PRAYER_BACKUP);
                js.cancel(JOB_ID_WATCHDOG);
                js.cancel(JOB_ID_EXPEDITED);
                js.cancel(JOB_ID_MEDIUM);
            }
        } catch (Exception ignored) {
        }
    }

    @Override
    public boolean onStartJob(final JobParameters params) {
        final Context appCtx = getApplicationContext();
        final int jobId = params != null ? params.getJobId() : -1;
        // Extract the OS-granted per-job Network handle (API 28+) so Android 14-16 eBPF firewall
        // allows outbound HTTPS requests during Doze / background / post-swipe-away wakeups.
        final Network jobNetwork = (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && params != null)
                ? params.getNetwork()
                : null;

        Thread worker = new Thread(new Runnable() {
            @Override
            public void run() {
                boolean acquiredPollSlot = false;
                try {
                    TibyanPushService.initAppContext(appCtx);
                    if (!TibyanNotificationHelper.isUserUnlocked(appCtx)) {
                        return;
                    }
                    final boolean hasActiveUser = TibyanNotificationHelper.readUserContext(appCtx) != null;
                    final boolean fgRunningBefore = TibyanPushService.isForegroundRunning();

                    // Pre-arm partner job & Doze backup alarm on entry with quota-safe intervals so
                    // swiping away or STOP_REASON_QUOTA never breaks background delivery.
                    if (jobId != JOB_ID_PRAYER_BACKUP && hasActiveUser) {
                        long fastDelay = fgRunningBefore ? FAST_DELAY_WITH_FGS_MS : FAST_DELAY_NO_FGS_MS;
                        long watchdogDelay = fgRunningBefore ? WATCHDOG_DELAY_WITH_FGS_MS : WATCHDOG_DELAY_NO_FGS_MS;
                        long mediumDelay = fgRunningBefore ? MEDIUM_DELAY_WITH_FGS_MS : MEDIUM_DELAY_NO_FGS_MS;
                        if (jobId == JOB_ID_FAST) {
                            scheduleWatchdog(appCtx, watchdogDelay);
                            scheduleMedium(appCtx, mediumDelay);
                        } else {
                            scheduleFast(appCtx, fastDelay);
                            scheduleWatchdog(appCtx, watchdogDelay);
                            if (jobId != JOB_ID_MEDIUM) {
                                scheduleMedium(appCtx, mediumDelay);
                            }
                        }
                        TibyanPushService.scheduleRestartAlarm(appCtx, fgRunningBefore ? 180_000L : 45_000L);
                    }

                    TibyanPushService.acquirePollWakeLock(appCtx, 20_000L);
                    if (TibyanPrayerScheduler.isSessionActive(appCtx)) {
                        TibyanPrayerScheduler.checkDuePrayersAndNotify(appCtx);
                        TibyanPrayerScheduler.scheduleNextPrayerAlarm(appCtx);
                    }

                    if (jobId != JOB_ID_PRAYER_BACKUP && hasActiveUser) {
                        // Self-heal the real-time remoteMessaging Foreground Service when the user
                        // granted Unrestricted Battery (officially exempt from background FGS limits).
                        if (!fgRunningBefore && TibyanBatteryHelper.isIgnoring(appCtx)) {
                            TibyanPushService.start(appCtx);
                        } else if (fgRunningBefore) {
                            TibyanRealtimeWakeClient.verifyLivenessOrReconnect(appCtx);
                            TibyanRealtimeWakeClient.triggerReconnectIfDisconnected(appCtx);
                        }
                        // Always ensure in-process Realtime WebSocket + adaptive polling daemon are
                        // active whenever JobScheduler wakes the process (including ColorOS when OEM
                        // background toggle is ON even if AOSP isIgnoringBatteryOptimizations is false).
                        TibyanPushService.ensureDaemonRunning(appCtx);

                        // Execute ONE fast eBPF-network-bound poll (finishes in ~0.3-2s) instead of
                        // burning 20s of JobScheduler quota with sleep loops.
                        acquiredPollSlot = IS_JOB_POLLING.compareAndSet(false, true);
                        if (acquiredPollSlot) {
                            TibyanNotificationPoller.pollOnce(appCtx, jobNetwork);
                            TibyanPrayerScheduler.checkDuePrayersAndNotify(appCtx);
                        }

                        boolean fgRunningNow = TibyanPushService.isForegroundRunning();
                        scheduleFast(appCtx, fgRunningNow ? FAST_DELAY_WITH_FGS_MS : FAST_DELAY_NO_FGS_MS);
                        scheduleWatchdog(appCtx, fgRunningNow ? WATCHDOG_DELAY_WITH_FGS_MS : WATCHDOG_DELAY_NO_FGS_MS);
                        scheduleMedium(appCtx, fgRunningNow ? MEDIUM_DELAY_WITH_FGS_MS : MEDIUM_DELAY_NO_FGS_MS);
                        if (!fgRunningNow) {
                            scheduleExpedited(appCtx);
                        }
                        TibyanPushService.scheduleRestartAlarm(appCtx, fgRunningNow ? 180_000L : 25_000L);
                    }
                } finally {
                    if (acquiredPollSlot) {
                        IS_JOB_POLLING.set(false);
                    }
                    TibyanPushService.releasePollWakeLock();
                    jobFinished(params, false);
                }
            }
        }, "tibyan-keepalive-job");
        worker.setDaemon(true);
        worker.start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        final Context appCtx = getApplicationContext();
        final int jobId = params != null ? params.getJobId() : -1;
        if (jobId == JOB_ID_PRAYER_BACKUP) {
            if (TibyanPrayerScheduler.isSessionActive(appCtx)) {
                TibyanPushService.runInBackground(new Runnable() {
                    @Override
                    public void run() {
                        TibyanPrayerScheduler.scheduleNextPrayerAlarm(appCtx);
                    }
                });
                return true;
            }
            return false;
        }
        if (TibyanNotificationHelper.isUserUnlocked(appCtx)
                && TibyanNotificationHelper.readUserContext(appCtx) != null) {
            TibyanPushService.runInBackground(new Runnable() {
                @Override
                public void run() {
                    boolean fgRunning = TibyanPushService.isForegroundRunning();
                    scheduleFast(appCtx, fgRunning ? FAST_DELAY_WITH_FGS_MS : FAST_DELAY_NO_FGS_MS);
                    scheduleWatchdog(appCtx, fgRunning ? WATCHDOG_DELAY_WITH_FGS_MS : WATCHDOG_DELAY_NO_FGS_MS);
                    scheduleMedium(appCtx, fgRunning ? MEDIUM_DELAY_WITH_FGS_MS : MEDIUM_DELAY_NO_FGS_MS);
                    TibyanPushService.scheduleRestartAlarm(appCtx, fgRunning ? 60_000L : 30_000L);
                }
            });
            return jobId != JOB_ID_EXPEDITED;
        }
        return false;
    }
}
