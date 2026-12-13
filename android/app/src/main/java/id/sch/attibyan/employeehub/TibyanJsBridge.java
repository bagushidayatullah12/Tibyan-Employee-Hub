package id.sch.attibyan.employeehub;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import androidx.core.content.FileProvider;
import java.io.File;
import java.io.FileOutputStream;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ThreadFactory;
import org.json.JSONObject;

public class TibyanJsBridge {
    private static final ExecutorService BRIDGE_EXECUTOR =
            Executors.newSingleThreadExecutor(new ThreadFactory() {
                @Override
                public Thread newThread(Runnable r) {
                    Thread t = new Thread(r, "tibyan-js-bridge-bg");
                    t.setDaemon(true);
                    return t;
                }
            });
    private static final Set<String> ALLOWED_DOCUMENT_MIME_TYPES = new HashSet<>(Arrays.asList(
            "application/pdf",
            "text/csv",
            "text/plain",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "application/vnd.ms-excel",
            "image/png",
            "image/jpeg"
    ));

    private static final int MAX_DOCUMENT_BASE64_LENGTH = 20 * 1024 * 1024; // ~15 MB decoded cap
    private static final String EXPORT_CACHE_SUBDIR = "tibyan_exports";

    private static boolean isTrustedApkDownloadHost(String rawHost) {
        if (rawHost == null || rawHost.isEmpty()) {
            return false;
        }
        String host = rawHost.toLowerCase(Locale.ROOT);
        return "tibyan-employee-hub.vercel.app".equals(host)
                || "gclbfgszstthdsbtwsjg.supabase.co".equals(host)
                || "attibyan.sch.id".equals(host)
                || host.endsWith(".attibyan.sch.id");
    }

    public static void purgeExportedDocumentCache(Context context, long maxAgeMs) {
        if (context == null) return;
        try {
            File exportDir = new File(context.getCacheDir(), EXPORT_CACHE_SUBDIR);
            if (!exportDir.exists() || !exportDir.isDirectory()) return;
            File[] files = exportDir.listFiles();
            if (files == null) return;
            long now = System.currentTimeMillis();
            for (File f : files) {
                if (f != null && f.isFile()) {
                    if (maxAgeMs <= 0L || (now - f.lastModified()) >= maxAgeMs) {
                        //noinspection ResultOfMethodCallIgnored
                        f.delete();
                    }
                }
            }
        } catch (Throwable ignored) {
        }
    }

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
    public boolean hasNativeCompassSensor() {
        return activity != null
                && activity.getCompassManager() != null
                && activity.getCompassManager().hasCompassSensor();
    }

    @JavascriptInterface
    public void startCompass(double lat, double lng, double elev) {
        if (activity != null && activity.getCompassManager() != null) {
            activity.getCompassManager().start(lat, lng, elev);
        }
    }

    @JavascriptInterface
    public void stopCompass() {
        if (activity != null && activity.getCompassManager() != null) {
            activity.getCompassManager().stop();
        }
    }

    @JavascriptInterface
    public void setHasOpenOverlay(boolean hasOpen) {
        if (activity != null) {
            activity.setJsHasOpenOverlay(hasOpen);
        }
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
    public void showHeadsUp(final String id, final String title, final String body, final String url) {
        showHeadsUpWithSound(id, title, body, url, "", "");
    }

    @JavascriptInterface
    public void showHeadsUpWithSound(
            final String id,
            final String title,
            final String body,
            final String url,
            final String soundVariant,
            final String eventType
    ) {
        BRIDGE_EXECUTOR.execute(new Runnable() {
            @Override
            public void run() {
                if (!TibyanNotificationHelper.areNotificationsEnabled(context) && activity != null) {
                    activity.runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            activity.requestNotificationPermissionIfNeeded();
                        }
                    });
                }
                TibyanNotificationHelper.showHeadsUpNotification(
                        context,
                        id,
                        title,
                        body,
                        url,
                        eventType,
                        null,
                        soundVariant
                );
            }
        });
    }

    @JavascriptInterface
    public boolean areNotificationsEnabled() {
        return TibyanNotificationHelper.areNotificationsEnabled(context);
    }

    @JavascriptInterface
    public void requestNotificationPermission() {
        if (activity != null) {
            activity.runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    activity.requestNotificationPermissionIfNeeded();
                }
            });
        }
    }

    @JavascriptInterface
    public void syncUserContext(final String jsonContext) {
        if (jsonContext == null || jsonContext.isEmpty()) return;
        TibyanNotificationHelper.writeUserContext(context, jsonContext);
        // Promote remoteMessaging Foreground Service synchronously while MainActivity is still visible
        // instead of waiting behind BRIDGE_EXECUTOR (prevents Android 12-16 background-FGS misses).
        TibyanPushService.start(context, jsonContext);
        BRIDGE_EXECUTOR.execute(new Runnable() {
            @Override
            public void run() {
                TibyanPrayerScheduler.setSessionActive(context, true);
                try {
                    JSONObject root = new JSONObject(jsonContext);
                    JSONObject prayerObj = root.optJSONObject("prayerSettings");
                    if (prayerObj != null) {
                        TibyanPrayerScheduler.saveConfigFromJson(context, prayerObj.toString());
                    }
                } catch (Throwable ignored) {
                }
                TibyanPushService.start(context, jsonContext);
                TibyanRealtimeWakeClient.ensureConnected(context);
                TibyanKeepAliveJobService.schedule(context);
                TibyanPushService.scheduleRestartAlarm(context, 30_000L);
                TibyanPrayerScheduler.scheduleNextPrayerAlarm(context);
                // Only run silentSeedOnly on the very first cold login seed; routine resyncs
                // (TOKEN_REFRESHED, online, visibilitychange, 8s retry) must NEVER swallow unread pushes!
                if (!TibyanNotificationHelper.isInitialSeedDone(context)) {
                    TibyanNotificationPoller.pollOnce(context, null, true, true);
                } else {
                    TibyanNotificationPoller.pollOnce(context, null, false, false);
                }
                TibyanPrayerScheduler.checkDuePrayersAndNotify(context);
            }
        });
    }

    @JavascriptInterface
    public void syncPrayerConfig(final String jsonConfig) {
        if (jsonConfig == null || jsonConfig.isEmpty()) return;
        BRIDGE_EXECUTOR.execute(new Runnable() {
            @Override
            public void run() {
                TibyanPrayerScheduler.setSessionActive(context, true);
                TibyanPrayerScheduler.saveConfigFromJson(context, jsonConfig);
                TibyanPrayerScheduler.scheduleNextPrayerAlarm(context);
                TibyanPrayerScheduler.checkDuePrayersAndNotify(context);
            }
        });
    }

    /** Logout: forget the user, purge cached exported documents, stop the service and the watchdog. */
    @JavascriptInterface
    public void clearUserContext() {
        TibyanNotificationHelper.clearUserContext(context);
        BRIDGE_EXECUTOR.execute(new Runnable() {
            @Override
            public void run() {
                purgeExportedDocumentCache(context, 0L);
                TibyanNotificationHelper.purgeServiceNotification(context);
                TibyanPrayerScheduler.setSessionActive(context, false);
                TibyanPrayerScheduler.cancelNextAlarm(context);
                TibyanKeepAliveJobService.cancel(context);
                TibyanPushService.stopDaemon(context);
                try {
                    context.stopService(new Intent(context, TibyanPushService.class));
                } catch (Exception ignored) {
                }
            }
        });
    }

    @JavascriptInterface
    public boolean isNotificationSeen(String id) {
        return TibyanNotificationHelper.isNotificationSeen(context, id);
    }

    @JavascriptInterface
    public void markNotificationSeen(final String id) {
        BRIDGE_EXECUTOR.execute(new Runnable() {
            @Override
            public void run() {
                TibyanNotificationHelper.markNotificationSeen(context, id);
            }
        });
    }

    @JavascriptInterface
    public void markNotificationsSeenBatch(final String jsonArrayIds) {
        if (jsonArrayIds == null || jsonArrayIds.isEmpty()) return;
        BRIDGE_EXECUTOR.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    org.json.JSONArray arr = new org.json.JSONArray(jsonArrayIds);
                    java.util.List<String> ids = new java.util.ArrayList<>(arr.length());
                    for (int i = 0; i < arr.length(); i++) {
                        String id = arr.optString(i, "").trim();
                        if (!id.isEmpty()) {
                            ids.add(id);
                        }
                    }
                    if (!ids.isEmpty()) {
                        TibyanNotificationHelper.markNotificationsSeenBatch(context, ids);
                    }
                } catch (Throwable ignored) {
                }
            }
        });
    }

    @JavascriptInterface
    public boolean isIgnoringBatteryOptimizations() {
        return TibyanBatteryHelper.isIgnoring(context);
    }

    @JavascriptInterface
    public boolean isBackgroundSetupAcknowledged() {
        return TibyanBatteryHelper.isBackgroundSetupAcknowledged(context);
    }

    @JavascriptInterface
    public void setBackgroundSetupAcknowledged(final boolean acknowledged) {
        TibyanBatteryHelper.setBackgroundSetupAcknowledged(context, acknowledged);
    }

    @JavascriptInterface
    public void requestIgnoreBatteryOptimizations() {
        TibyanBatteryHelper.request(context);
    }

    @JavascriptInterface
    public boolean canUseFullScreenIntent() {
        return TibyanNotificationHelper.canUseFullScreenIntent(context);
    }

    @JavascriptInterface
    public void openFullScreenIntentSettings() {
        TibyanNotificationHelper.openFullScreenIntentSettings(context);
    }

    @JavascriptInterface
    public void openLockscreenWakeSettings() {
        TibyanNotificationHelper.openLockscreenWakeSettings(context);
    }

    @JavascriptInterface
    public void openOemAutoStartSettings() {
        TibyanBatteryHelper.openOemAutoStartSettings(context);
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

    @JavascriptInterface
    public int getInstalledApkVersionCode() {
        try {
            PackageInfo pInfo = context.getPackageManager().getPackageInfo(context.getPackageName(), 0);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                return (int) pInfo.getLongVersionCode();
            }
            return pInfo.versionCode;
        } catch (Exception e) {
            return 0;
        }
    }

    @JavascriptInterface
    public String getNativePushDiagnostics() {
        return TibyanNotificationPoller.getDiagnosticsJson(context);
    }

    @JavascriptInterface
    public void triggerImmediatePoll() {
        BRIDGE_EXECUTOR.execute(new Runnable() {
            @Override
            public void run() {
                if (TibyanNotificationHelper.readUserContext(context) != null) {
                    TibyanPushService.start(context);
                    TibyanRealtimeWakeClient.triggerReconnectIfDisconnected(context);
                    TibyanNotificationPoller.pollOnce(context, null, true);
                }
            }
        });
    }

    @JavascriptInterface
    public void openIgnoreBatteryOptimizationList() {
        TibyanBatteryHelper.openIgnoreBatteryOptimizationList(context);
    }

    @JavascriptInterface
    public void scheduleNativeDelayedTestPush(final int delaySeconds, final String title, final String body) {
        TibyanPushService.scheduleDelayedSelfTestAlarm(context, delaySeconds, title, body);
    }

    @JavascriptInterface
    public String getInstalledApkVersionName() {
        try {
            PackageInfo pInfo = context.getPackageManager().getPackageInfo(context.getPackageName(), 0);
            return pInfo.versionName != null ? pInfo.versionName : "1.12";
        } catch (Exception e) {
            return "1.12";
        }
    }

    @JavascriptInterface
    public boolean openExternalApkDownload(String url) {
        if (url == null || !url.startsWith("https://")) {
            return false;
        }
        try {
            Uri parsed = Uri.parse(url);
            if (!isTrustedApkDownloadHost(parsed.getHost())) {
                return false;
            }
            Intent intent = new Intent(Intent.ACTION_VIEW, parsed);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @JavascriptInterface
    public boolean saveAndOpenDocument(String base64Content, String fileName, String mimeType) {
        if (base64Content == null || base64Content.isEmpty() || fileName == null) {
            return false;
        }
        if (base64Content.length() > MAX_DOCUMENT_BASE64_LENGTH) {
            return false;
        }
        try {
            String safeName = fileName.replaceAll("[^A-Za-z0-9._-]", "_").replaceAll("^\\.+", "");
            if (safeName.isEmpty() || ".".equals(safeName) || "..".equals(safeName)) {
                safeName = "dokumen-tibyan.pdf";
            }
            byte[] decoded = Base64.decode(base64Content, Base64.DEFAULT);
            File exportDir = new File(context.getCacheDir(), EXPORT_CACHE_SUBDIR);
            if (!exportDir.exists()) {
                //noinspection ResultOfMethodCallIgnored
                exportDir.mkdirs();
            }
            // Opportunistically clean stale exports (> 1 hour old)
            purgeExportedDocumentCache(context, 60L * 60L * 1000L);
            File outFile = new File(exportDir, safeName);
            String canonicalExportDir = exportDir.getCanonicalPath();
            String canonicalOutFile = outFile.getCanonicalPath();
            if (!canonicalOutFile.startsWith(canonicalExportDir + File.separator)) {
                return false;
            }
            try (FileOutputStream fos = new FileOutputStream(outFile)) {
                fos.write(decoded);
                fos.flush();
            }

            Uri uri = FileProvider.getUriForFile(
                    context,
                    context.getPackageName() + ".fileprovider",
                    outFile
            );
            String normalizedMime = mimeType != null ? mimeType.trim().toLowerCase(Locale.ROOT) : "";
            String safeMime = ALLOWED_DOCUMENT_MIME_TYPES.contains(normalizedMime)
                    ? normalizedMime
                    : "application/pdf";

            Intent viewIntent = new Intent(Intent.ACTION_VIEW);
            viewIntent.setDataAndType(uri, safeMime);
            viewIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);

            if (viewIntent.resolveActivity(context.getPackageManager()) != null) {
                context.startActivity(viewIntent);
                return true;
            }

            Intent shareIntent = new Intent(Intent.ACTION_SEND);
            shareIntent.setType(safeMime);
            shareIntent.putExtra(Intent.EXTRA_STREAM, uri);
            shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

            Intent chooser = Intent.createChooser(shareIntent, "Buka atau Bagikan Dokumen");
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(chooser);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @JavascriptInterface
    public boolean canAuthenticateBiometric() {
        return activity != null && activity.canAuthenticateBiometric();
    }

    @JavascriptInterface
    public boolean authenticateBiometric(final String title, final String subtitle) {
        if (activity == null) {
            return false;
        }
        activity.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                activity.triggerBiometricAuthentication(title, subtitle);
            }
        });
        return true;
    }
}
