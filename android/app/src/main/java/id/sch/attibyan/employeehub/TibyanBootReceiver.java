package id.sch.attibyan.employeehub;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class TibyanBootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null) return;
        final Context appCtx = context.getApplicationContext();
        TibyanNotificationHelper.purgeServiceNotification(appCtx);
        if (TibyanNotificationHelper.readUserContext(appCtx) == null) return;

        final PendingResult pendingResult = goAsync();
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    TibyanPushService.ensureDaemonRunning(appCtx);
                    TibyanNotificationPoller.pollOnce(appCtx);
                    TibyanKeepAliveJobService.scheduleFast(appCtx, 2000L);
                    TibyanPushService.scheduleRestartAlarm(appCtx, 6000L);
                    TibyanPushService.start(appCtx);
                } catch (Exception ignored) {
                } finally {
                    try {
                        pendingResult.finish();
                    } catch (Exception ignored) {
                    }
                }
            }
        }).start();
    }
}
