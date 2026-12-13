package id.sch.attibyan.employeehub;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.SystemClock;

public class TibyanBootReceiver extends BroadcastReceiver {
    private static final long MAX_RECEIVER_BUDGET_MS = 6500L;

    private static boolean isAllowedAction(String action) {
        return Intent.ACTION_BOOT_COMPLETED.equals(action)
                || "android.intent.action.LOCKED_BOOT_COMPLETED".equals(action)
                || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)
                || "android.intent.action.QUICKBOOT_POWERON".equals(action)
                || "com.htc.intent.action.QUICKBOOT_POWERON".equals(action)
                || "android.intent.action.REBOOT".equals(action)
                || Intent.ACTION_TIME_CHANGED.equals(action)
                || Intent.ACTION_TIMEZONE_CHANGED.equals(action)
                || TibyanPushService.ACTION_RESTART.equals(action);
    }

    private static boolean isBootExemptionAction(String action) {
        return Intent.ACTION_BOOT_COMPLETED.equals(action)
                || "android.intent.action.LOCKED_BOOT_COMPLETED".equals(action)
                || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)
                || "android.intent.action.QUICKBOOT_POWERON".equals(action)
                || "com.htc.intent.action.QUICKBOOT_POWERON".equals(action)
                || "android.intent.action.REBOOT".equals(action);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null || !isAllowedAction(intent.getAction())) {
            return;
        }
        final String action = intent.getAction();
        final String selfTestId = TibyanPushService.ACTION_RESTART.equals(action)
                ? intent.getStringExtra(TibyanPushService.EXTRA_SELF_TEST_ID)
                : null;
        final String selfTestTitle = TibyanPushService.ACTION_RESTART.equals(action)
                ? intent.getStringExtra(TibyanPushService.EXTRA_SELF_TEST_TITLE)
                : null;
        final String selfTestBody = TibyanPushService.ACTION_RESTART.equals(action)
                ? intent.getStringExtra(TibyanPushService.EXTRA_SELF_TEST_BODY)
                : null;
        final Context appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;
        // Guard custom ACTION_RESTART against external third-party app spoofing via install-unique secret token
        if (TibyanPushService.ACTION_RESTART.equals(action)
                && !TibyanPushService.isValidRestartToken(appCtx, intent)) {
            return;
        }
        final PendingResult pendingResult = goAsync();
        final long startedAtElapsed = SystemClock.elapsedRealtime();
        final long receiverWallStartMs = System.currentTimeMillis();

        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    TibyanPushService.acquirePollWakeLock(appCtx, 25_000L);
                    TibyanPushService.initAppContext(appCtx);

                    // Direct Boot (Before First Unlock / BFU): CE storage & Keystore are still locked.
                    // Check zero-PII Device-Protected flag only; if active session exists, promote
                    // remoteMessaging FGS into quiet standby so ACTION_USER_UNLOCKED wakes push in <1s.
                    if (!TibyanNotificationHelper.isUserUnlocked(appCtx)) {
                        if (TibyanNotificationHelper.hasDeviceProtectedSessionFlag(appCtx)) {
                            TibyanNotificationHelper.recordBootRecoveryTimestamp(appCtx);
                            if (!TibyanPushService.isForegroundRunning()) {
                                TibyanPushService.startFromBoot(appCtx);
                                try {
                                    Thread.sleep(350L);
                                } catch (InterruptedException ignored) {
                                }
                            }
                        }
                        return;
                    }

                    boolean hasUser = TibyanNotificationHelper.readUserContext(appCtx) != null;
                    boolean isBootAction = isBootExemptionAction(action);
                    boolean wasFgsRunning = TibyanPushService.isForegroundRunning();
                    if (hasUser) {
                        TibyanPushService.resetPrimaryAlarmState();
                        TibyanPushService.resetDozeBackupState();

                        // On Android 12-16 (API 31-36), BOOT_COMPLETED / MY_PACKAGE_REPLACED grant an official
                        // background-FGS exemption for remoteMessaging even when battery optimization is not ignored.
                        // Never promote from inexact ACTION_RESTART unless battery optimization is Unrestricted.
                        boolean canStartFgsFromBackground =
                                isBootAction
                                        || Build.VERSION.SDK_INT < Build.VERSION_CODES.S
                                        || TibyanBatteryHelper.isIgnoring(appCtx);
                        if (!wasFgsRunning && canStartFgsFromBackground) {
                            if (isBootAction) {
                                TibyanNotificationHelper.recordBootRecoveryTimestamp(appCtx);
                                TibyanPushService.startFromBoot(appCtx);
                            } else {
                                TibyanPushService.start(appCtx);
                            }
                            // Brief settle so startForeground() promotes on main looper and opens Android 16 eBPF network gate
                            try {
                                Thread.sleep(350L);
                            } catch (InterruptedException ignored) {
                            }
                        }

                        TibyanPushService.scheduleRestartAlarm(appCtx, 30_000L);
                        if (isBootAction) {
                            TibyanKeepAliveJobService.scheduleForBootRecovery(appCtx);
                        }
                        TibyanKeepAliveJobService.schedule(appCtx);
                        TibyanKeepAliveJobService.scheduleExpedited(appCtx);
                    }

                    // Always verify due prayers and re-arm native prayer alarm on unlocked boot, package update,
                    // clock adjustment, or timezone change when session is active.
                    TibyanPrayerScheduler.checkDuePrayersAndNotify(appCtx);
                    TibyanPrayerScheduler.scheduleNextPrayerAlarm(appCtx);

                    if (hasUser) {
                        TibyanPushService.ensureDaemonRunning(appCtx);
                        if (wasFgsRunning) {
                            TibyanRealtimeWakeClient.verifyLivenessOrReconnect(appCtx);
                            TibyanRealtimeWakeClient.triggerReconnectIfDisconnected(appCtx);
                        } else if (!TibyanPushService.isForegroundRunning()) {
                            // Yield briefly (<= 1200ms) so JOB_ID_EXPEDITED (with OS eBPF params.getNetwork())
                            // gets priority access to TibyanNotificationPoller without IS_POLLING race.
                            for (int waitIdx = 0; waitIdx < 6; waitIdx++) {
                                if (TibyanNotificationPoller.hasSucceededSince(receiverWallStartMs)) {
                                    break;
                                }
                                if ((SystemClock.elapsedRealtime() - startedAtElapsed) >= (MAX_RECEIVER_BUDGET_MS - 3000L)) {
                                    break;
                                }
                                try {
                                    Thread.sleep(200L);
                                } catch (InterruptedException ie) {
                                    break;
                                }
                            }
                        }

                        // Poll immediately with strict < 6.5s ANR-safe budget (never exceeding Android 16's
                        // 10s BroadcastReceiver limit) and exit early as soon as the server poll succeeds.
                        if (!TibyanNotificationPoller.hasSucceededSince(receiverWallStartMs)) {
                            for (int tick = 0; tick < 3; tick++) {
                                if ((SystemClock.elapsedRealtime() - startedAtElapsed) >= MAX_RECEIVER_BUDGET_MS) {
                                    break;
                                }
                                boolean pollSucceeded = TibyanNotificationPoller.pollOnce(appCtx, null);
                                TibyanPrayerScheduler.checkDuePrayersAndNotify(appCtx);
                                if (pollSucceeded) {
                                    break;
                                }
                                if (tick < 2 && (SystemClock.elapsedRealtime() - startedAtElapsed) < (MAX_RECEIVER_BUDGET_MS - 1500L)) {
                                    try {
                                        Thread.sleep(1500L);
                                    } catch (InterruptedException ie) {
                                        break;
                                    }
                                }
                            }
                        }

                        if (selfTestTitle != null && !selfTestTitle.trim().isEmpty()) {
                            String effectiveTestId = (selfTestId != null && !selfTestId.trim().isEmpty())
                                    ? selfTestId.trim()
                                    : ("native-self-test-" + (receiverWallStartMs / 15_000L));
                            if (!TibyanNotificationHelper.isNotificationSeen(appCtx, effectiveTestId)) {
                                String effectiveBody = (selfTestBody != null && !selfTestBody.trim().isEmpty())
                                        ? selfTestBody.trim()
                                        : "Alhamdulillah! Notifikasi latar belakang Android APK berhasil muncul saat aplikasi ditutup.";
                                TibyanNotificationHelper.showHeadsUpNotification(
                                        appCtx,
                                        effectiveTestId,
                                        selfTestTitle.trim(),
                                        effectiveBody,
                                        "/notifications",
                                        "announcement.published",
                                        "native.self.test:" + effectiveTestId,
                                        "announcement"
                                );
                            }
                        }

                        if (isBootAction) {
                            TibyanKeepAliveJobService.scheduleForBootRecovery(appCtx);
                        } else {
                            TibyanKeepAliveJobService.scheduleForSwipeRecovery(appCtx);
                        }
                        TibyanKeepAliveJobService.schedule(appCtx);
                        TibyanPushService.scheduleRestartAlarm(appCtx, 30_000L);
                    }
                } catch (Throwable ignored) {
                } finally {
                    TibyanPushService.releasePollWakeLock();
                    try {
                        pendingResult.finish();
                    } catch (Throwable ignored) {
                    }
                }
            }
        }, "tibyan-boot-receiver").start();
    }
}
