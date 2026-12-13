package id.sch.attibyan.employeehub;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.PowerManager;

/**
 * Wakeup BroadcastReceiver fired at each of the 5 obligatory prayer times to trigger the
 * native Heads-Up alert cleanly (even while the app is closed or screen is locked) and arm
 * the following prayer alarm.
 */
public class TibyanPrayerAlarmReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null) return;
        final Context appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;
        final PendingResult pendingResult = goAsync();

        PowerManager.WakeLock wakeLock = null;
        try {
            PowerManager pm = (PowerManager) appCtx.getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "tibyan:prayerAlarmWakeLock");
                wakeLock.setReferenceCounted(false);
                wakeLock.acquire(15_000L);
            }
        } catch (Throwable ignored) {
            wakeLock = null;
        }
        final PowerManager.WakeLock heldWakeLock = wakeLock;

        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    TibyanPrayerScheduler.checkDuePrayersAndNotify(appCtx);
                    TibyanPrayerScheduler.scheduleNextPrayerAlarm(appCtx);
                    if (TibyanNotificationHelper.readUserContext(appCtx) != null) {
                        TibyanPushService.ensureDaemonRunning(appCtx);
                    }
                } catch (Throwable ignored) {
                } finally {
                    try {
                        if (heldWakeLock != null && heldWakeLock.isHeld()) {
                            heldWakeLock.release();
                        }
                    } catch (Throwable ignored) {
                    }
                    try {
                        pendingResult.finish();
                    } catch (Throwable ignored) {
                    }
                }
            }
        }, "tibyan-prayer-alarm").start();
    }
}
