package id.sch.attibyan.employeehub;

import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.provider.Settings;
import android.webkit.JavascriptInterface;

public class TibyanJsBridge {
    private final Context context;
    private final MainActivity activity;

    public TibyanJsBridge(MainActivity activity) {
        this.context = activity.getApplicationContext();
        this.activity = activity;
    }

    public TibyanJsBridge(Context context) {
        this.context = context.getApplicationContext();
        this.activity = context instanceof MainActivity ? (MainActivity) context : null;
    }

    @JavascriptInterface
    public boolean isNativeApk() {
        return true;
    }

    @JavascriptInterface
    public int getStatusBarHeightDp() {
        return activity != null ? activity.getStatusBarHeightDp() : 0;
    }

    @JavascriptInterface
    public int getNavigationBarHeightDp() {
        return activity != null ? activity.getNavigationBarHeightDp() : 0;
    }

    @JavascriptInterface
    public void setStatusBarTheme(final boolean isDark) {
        if (activity != null) {
            activity.setStatusBarTheme(isDark);
        }
    }

    @JavascriptInterface
    public void showHeadsUp(String id, String title, String body, String url) {
        TibyanNotificationHelper.showHeadsUpNotification(context, id, title, body, url);
    }

    @JavascriptInterface
    public void syncUserContext(String jsonContext) {
        if (jsonContext == null || jsonContext.isEmpty()) return;
        TibyanNotificationHelper.writeUserContext(context, jsonContext);
        TibyanKeepAliveJobService.schedule(context);
        TibyanPushService.scheduleRestartAlarm(context, 4000L);
        TibyanPushService.start(context, jsonContext);
        new Thread(new Runnable() {
            @Override
            public void run() {
                TibyanNotificationPoller.pollOnce(context);
            }
        }).start();
    }

    /** Logout: forget the user, stop the service and the watchdog. */
    @JavascriptInterface
    public void clearUserContext() {
        TibyanNotificationHelper.clearUserContext(context);
        TibyanNotificationHelper.purgeServiceNotification(context);
        TibyanKeepAliveJobService.cancel(context);
        TibyanPushService.stopDaemon(context);
        try {
            context.stopService(new Intent(context, TibyanPushService.class));
        } catch (Exception ignored) {
        }
    }

    @JavascriptInterface
    public void markNotificationSeen(String id) {
        TibyanNotificationHelper.markNotificationSeen(context, id);
    }

    @JavascriptInterface
    public boolean isIgnoringBatteryOptimizations() {
        return TibyanBatteryHelper.isIgnoring(context);
    }

    @JavascriptInterface
    public void requestIgnoreBatteryOptimizations() {
        TibyanBatteryHelper.request(context);
    }

    @JavascriptInterface
    public void openNotificationSettings() {
        try {
            Intent intent = new Intent();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                intent.setAction(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                intent.putExtra(Settings.EXTRA_APP_PACKAGE, context.getPackageName());
            } else {
                intent.setAction("android.settings.APP_NOTIFICATION_SETTINGS");
                intent.putExtra("app_package", context.getPackageName());
                intent.putExtra("app_uid", context.getApplicationInfo().uid);
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
        } catch (Exception ignored) {
        }
    }
}
