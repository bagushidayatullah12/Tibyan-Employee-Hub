package id.sch.attibyan.employeehub;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;
import android.widget.Toast;

/** Battery-optimisation exemption helper (needed so OEMs & Android 12-16 do not freeze the app after swipe-away). */
public final class TibyanBatteryHelper {
    private static final String PREF_BATTERY_PROMPT_ACKNOWLEDGED = "battery_prompt_acknowledged_v1";
    private static final String PREF_AUTOSTART_PROMPT_ACKNOWLEDGED = "autostart_prompt_acknowledged_v1";

    private TibyanBatteryHelper() {}

    public static boolean isIgnoring(Context context) {
        if (context == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true;
        PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
        return pm != null && pm.isIgnoringBatteryOptimizations(context.getPackageName());
    }

    public static boolean isBackgroundSetupAcknowledged(Context context) {
        if (context == null) return true;
        if (isIgnoring(context)) return true;
        try {
            Context appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;
            SharedPreferences prefs = appCtx.getSharedPreferences(TibyanNotificationHelper.PREFS_NAME, Context.MODE_PRIVATE);
            return prefs.getBoolean(PREF_BATTERY_PROMPT_ACKNOWLEDGED, false)
                    || prefs.getBoolean(PREF_AUTOSTART_PROMPT_ACKNOWLEDGED, false);
        } catch (Throwable ignored) {
            return false;
        }
    }

    public static void setBackgroundSetupAcknowledged(Context context, boolean acknowledged) {
        if (context == null) return;
        try {
            Context appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;
            SharedPreferences prefs = appCtx.getSharedPreferences(TibyanNotificationHelper.PREFS_NAME, Context.MODE_PRIVATE);
            SharedPreferences.Editor ed = prefs.edit()
                    .putBoolean(PREF_BATTERY_PROMPT_ACKNOWLEDGED, acknowledged);
            if (Looper.myLooper() != Looper.getMainLooper()) {
                ed.commit();
            } else {
                ed.apply();
            }
        } catch (Throwable ignored) {
        }
    }

    private static void markAutoStartAcknowledged(Context context) {
        if (context == null) return;
        try {
            Context appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;
            SharedPreferences prefs = appCtx.getSharedPreferences(TibyanNotificationHelper.PREFS_NAME, Context.MODE_PRIVATE);
            SharedPreferences.Editor ed = prefs.edit()
                    .putBoolean(PREF_AUTOSTART_PROMPT_ACKNOWLEDGED, true)
                    .putBoolean(PREF_BATTERY_PROMPT_ACKNOWLEDGED, true);
            if (Looper.myLooper() != Looper.getMainLooper()) {
                ed.commit();
            } else {
                ed.apply();
            }
        } catch (Throwable ignored) {
        }
    }

    /**
     * Opens the App Info / Battery settings screen directly so users on Android 11-16 can select
     * "Baterai -> Tidak dibatasi (Unrestricted)" without relying on ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS
     * (which Android 16 silently dismisses when the manifest omits REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).
     */
    public static void request(Context context) {
        if (context == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.M || isIgnoring(context)) return;
        final Context appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;
        setBackgroundSetupAcknowledged(appCtx, true);
        new Handler(Looper.getMainLooper()).post(new Runnable() {
            @Override
            public void run() {
                try {
                    Toast.makeText(
                            appCtx,
                            "Pilih 'Baterai' \u2192 'Tidak dibatasi' (Izinkan aktivitas latar belakang & Mulai otomatis) agar notifikasi masuk saat aplikasi ditutup.",
                            Toast.LENGTH_LONG
                    ).show();
                } catch (Exception ignored) {
                }
            }
        });

        try {
            Intent appDetailsIntent = new Intent(
                    Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.fromParts("package", appCtx.getPackageName(), null)
            );
            appDetailsIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            appCtx.startActivity(appDetailsIntent);
            return;
        } catch (Exception ignored) {
        }

        try {
            Intent batteryListIntent = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
            batteryListIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            appCtx.startActivity(batteryListIntent);
            return;
        } catch (Exception ignored) {
        }

        try {
            Intent settingsIntent = new Intent(Settings.ACTION_SETTINGS);
            settingsIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            appCtx.startActivity(settingsIntent);
        } catch (Exception ignored) {
        }
    }

    /**
     * Opens Android's AOSP Battery Optimization allowlist directly so ColorOS / RealmeUI / MIUI users
     * can select "Tibyan Employee Hub -> Jangan optimalkan / Tidak dibatasi", flipping
     * PowerManager.isIgnoringBatteryOptimizations() to true for 24/7 post-swipe-away FGS self-healing.
     */
    public static void openIgnoreBatteryOptimizationList(Context context) {
        if (context == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return;
        final Context appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;
        setBackgroundSetupAcknowledged(appCtx, true);
        new Handler(Looper.getMainLooper()).post(new Runnable() {
            @Override
            public void run() {
                try {
                    Toast.makeText(
                            appCtx,
                            "Cari 'Tibyan Employee Hub' \u2192 pilih 'Jangan optimalkan / Tidak dibatasi' agar notifikasi real-time tetap hidup walau aplikasi ditutup dari Recent Apps.",
                            Toast.LENGTH_LONG
                    ).show();
                } catch (Exception ignored) {
                }
            }
        });

        try {
            Intent batteryListIntent = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
            batteryListIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            appCtx.startActivity(batteryListIntent);
            return;
        } catch (Exception ignored) {
        }

        request(appCtx);
    }

    /**
     * Opens OEM background auto-start / startup-manager screen (ColorOS/RealmeUI, MIUI/HyperOS,
     * Vivo, Samsung, Transsion, Huawei) with clean fallback to App Battery settings when unsupported.
     */
    public static void openOemAutoStartSettings(Context context) {
        if (context == null) return;
        final Context appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;
        markAutoStartAcknowledged(appCtx);
        final String[][] oemTargets = new String[][]{
                // OPPO / Realme / OnePlus (ColorOS 14-16 / OxygenOS / RealmeUI)
                {"com.oplus.battery", "com.oplus.startupapp.view.StartupAppListActivity"},
                {"com.oplus.battery", "com.oplus.powermanager.fuelgaue.PowerControlActivity"},
                {"com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity"},
                {"com.coloros.safecenter", "com.coloros.safecenter.startupapp.StartupAppListActivity"},
                {"com.oplus.safecenter", "com.oplus.safecenter.permission.startup.StartupAppListActivity"},
                {"com.oppo.safe", "com.oppo.safe.permission.startup.StartupAppListActivity"},
                {"com.coloros.oppoguardelf", "com.coloros.powermanager.fuelgaue.PowerUsageModelActivity"},
                // Xiaomi / Redmi / POCO (MIUI / HyperOS)
                {"com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity"},
                // Vivo / iQOO (Funtouch / OriginOS)
                {"com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgStartUpManagerActivity"},
                {"com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity"},
                // Samsung (One UI Sleeping Apps / Device Care)
                {"com.samsung.android.lool", "com.samsung.android.sm.battery.ui.BatteryActivity"},
                // Transsion (Infinix / Tecno / itel)
                {"com.transsion.phonemanager", "com.itel.autobootmanager.activity.AutoBootMgrActivity"},
                // Huawei / Honor
                {"com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"}
        };

        for (String[] target : oemTargets) {
            try {
                Intent intent = new Intent();
                intent.setComponent(new ComponentName(target[0], target[1]));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                appCtx.startActivity(intent);
                return;
            } catch (Throwable ignored) {
            }
        }

        // Clean fallback to App Info / Battery settings screen
        request(appCtx);
    }
}
