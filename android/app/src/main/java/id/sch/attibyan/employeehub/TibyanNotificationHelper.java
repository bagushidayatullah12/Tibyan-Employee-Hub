package id.sch.attibyan.employeehub;

import android.app.KeyguardManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import androidx.core.app.NotificationCompat;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

public class TibyanNotificationHelper {
    public static final String CHANNEL_ID_URGENT = "tibyan_urgent_heads_up_v7";
    public static final String CHANNEL_NAME_URGENT = "Notifikasi Penting & Pop-Up (Tibyan Hub)";
    public static final String CHANNEL_ID_SHADE = "tibyan_shade_silent_v1";
    public static final String CHANNEL_NAME_SHADE = "Notifikasi Riwayat (Tibyan Hub)";
    public static final String CHANNEL_ID_SERVICE = "tibyan_bg_service_v1";
    public static final String CHANNEL_NAME_SERVICE = "Layanan Sinkronisasi Latar Belakang";
    public static final String PREFS_NAME = "tibyan_push_prefs";
    public static final String KEY_SEEN_IDS = "seen_notification_ids";

    private static final String FILE_USER_CONTEXT = "tibyan_user_context.json";
    private static final String FILE_SEEN_IDS = "tibyan_seen_ids.txt";
    private static final String FILE_SEEN_INIT = "tibyan_seen_init.flag";

    private static volatile String cachedMemoryContext = null;

    public static void createNotificationChannels(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager manager = context.getSystemService(NotificationManager.class);
            if (manager == null) return;

            Uri defaultSoundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
            AudioAttributes audioAttributes = new AudioAttributes.Builder()
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .setUsage(AudioAttributes.USAGE_NOTIFICATION_COMMUNICATION_INSTANT)
                    .build();

            // 1. High-importance heads-up pop-up banner
            NotificationChannel urgentChannel = new NotificationChannel(
                    CHANNEL_ID_URGENT,
                    CHANNEL_NAME_URGENT,
                    NotificationManager.IMPORTANCE_HIGH
            );
            urgentChannel.setDescription("Menampilkan pop-up banner dari atas layar beserta suara dan getaran untuk pengajuan izin, cuti, slip gaji, dan pengumuman.");
            urgentChannel.enableLights(true);
            urgentChannel.enableVibration(true);
            urgentChannel.setVibrationPattern(new long[]{0, 350, 120, 350, 120, 400});
            urgentChannel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            urgentChannel.setShowBadge(true);
            urgentChannel.setSound(defaultSoundUri, audioAttributes);
            urgentChannel.setBypassDnd(true);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                urgentChannel.setAllowBubbles(true);
            }
            manager.createNotificationChannel(urgentChannel);

            // 2. Silent notification shade channel (for auto-retract retention without lingering banner)
            NotificationChannel shadeChannel = new NotificationChannel(
                    CHANNEL_ID_SHADE,
                    CHANNEL_NAME_SHADE,
                    NotificationManager.IMPORTANCE_DEFAULT
            );
            shadeChannel.setDescription("Menyimpan notifikasi di laci notifikasi atas tanpa memunculkan pop-up yang mengunci layar.");
            shadeChannel.enableLights(false);
            shadeChannel.enableVibration(false);
            shadeChannel.setSound(null, null);
            shadeChannel.setShowBadge(true);
            shadeChannel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            manager.createNotificationChannel(shadeChannel);

            // Delete legacy background service & old urgent notification channels
            try {
                manager.deleteNotificationChannel("tibyan_urgent_heads_up_v6");
                manager.deleteNotificationChannel("tibyan_urgent_heads_up_v5");
                manager.deleteNotificationChannel("tibyan_urgent_heads_up_v2");
                manager.deleteNotificationChannel(CHANNEL_ID_SERVICE);
                manager.cancel(9901);
            } catch (Exception ignored) {
            }
        }
    }

    /**
     * Purges the persistent "Notifikasi real-time aktif" notification and channel from status bar & lockscreen.
     */
    public static void purgeServiceNotification(Context context) {
        if (context == null) return;
        try {
            NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null) {
                manager.cancel(9901);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    manager.deleteNotificationChannel(CHANNEL_ID_SERVICE);
                }
            }
        } catch (Exception ignored) {
        }
    }

    /**
     * Cross-process safe user context persistence (RAM + filesDir + SharedPreferences fallback).
     */
    public static synchronized void writeUserContext(Context context, String jsonContext) {
        if (jsonContext == null || jsonContext.isEmpty()) return;
        cachedMemoryContext = jsonContext;
        try {
            File dir = context.getFilesDir();
            if (dir != null && !dir.exists()) {
                //noinspection ResultOfMethodCallIgnored
                dir.mkdirs();
            }
            File file = new File(dir, FILE_USER_CONTEXT);
            try (FileOutputStream fos = new FileOutputStream(file, false)) {
                fos.write(jsonContext.getBytes(StandardCharsets.UTF_8));
                fos.getFD().sync();
            }
        } catch (Exception ignored) {
        }
        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit().putString(TibyanNotificationPoller.KEY_USER_CONTEXT, jsonContext).commit();
        } catch (Exception ignored) {
        }
    }

    public static synchronized String readUserContext(Context context) {
        try {
            File file = new File(context.getFilesDir(), FILE_USER_CONTEXT);
            if (file.exists() && file.length() > 0) {
                StringBuilder sb = new StringBuilder();
                try (BufferedReader reader = new BufferedReader(
                        new InputStreamReader(new FileInputStream(file), StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = reader.readLine()) != null) {
                        sb.append(line);
                    }
                }
                String raw = sb.toString().trim();
                if (!raw.isEmpty()) {
                    cachedMemoryContext = raw;
                    return raw;
                }
            }
        } catch (Exception ignored) {
        }
        if (cachedMemoryContext != null && !cachedMemoryContext.isEmpty()) {
            return cachedMemoryContext;
        }
        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            String prefRaw = prefs.getString(TibyanNotificationPoller.KEY_USER_CONTEXT, null);
            if (prefRaw != null && !prefRaw.isEmpty()) {
                cachedMemoryContext = prefRaw;
                return prefRaw;
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    public static synchronized void clearUserContext(Context context) {
        cachedMemoryContext = null;
        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit().remove(TibyanNotificationPoller.KEY_USER_CONTEXT).commit();
        } catch (Exception ignored) {
        }
        try {
            File file = new File(context.getFilesDir(), FILE_USER_CONTEXT);
            if (file.exists()) {
                //noinspection ResultOfMethodCallIgnored
                file.delete();
            }
            File initFlag = new File(context.getFilesDir(), FILE_SEEN_INIT);
            if (initFlag.exists()) {
                //noinspection ResultOfMethodCallIgnored
                initFlag.delete();
            }
        } catch (Exception ignored) {
        }
    }

    public static synchronized boolean isInitialSeedDone(Context context) {
        try {
            return new File(context.getFilesDir(), FILE_SEEN_INIT).exists();
        } catch (Exception ignored) {
            return false;
        }
    }

    public static synchronized void markInitialSeedDone(Context context) {
        try {
            File file = new File(context.getFilesDir(), FILE_SEEN_INIT);
            if (!file.exists()) {
                try (FileOutputStream fos = new FileOutputStream(file, false)) {
                    fos.write("1".getBytes(StandardCharsets.UTF_8));
                    fos.getFD().sync();
                }
            }
        } catch (Exception ignored) {
        }
    }

    private static synchronized Set<String> readSeenSetFromDisk(Context context) {
        Set<String> result = new HashSet<>();
        try {
            File file = new File(context.getFilesDir(), FILE_SEEN_IDS);
            if (file.exists()) {
                try (BufferedReader reader = new BufferedReader(
                        new InputStreamReader(new FileInputStream(file), StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = reader.readLine()) != null) {
                        String trimmed = line.trim();
                        if (!trimmed.isEmpty()) result.add(trimmed);
                    }
                }
            }
        } catch (Exception ignored) {
        }
        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            Set<String> prefSet = prefs.getStringSet(KEY_SEEN_IDS, null);
            if (prefSet != null) result.addAll(prefSet);
        } catch (Exception ignored) {
        }
        return result;
    }

    public static synchronized boolean isNotificationSeen(Context context, String notifId) {
        if (notifId == null || notifId.isEmpty()) return false;
        if (notifId.startsWith("test-")) return false;
        return readSeenSetFromDisk(context).contains(notifId);
    }

    public static synchronized void markNotificationSeen(Context context, String notifId) {
        if (notifId == null || notifId.isEmpty() || notifId.startsWith("test-")) return;
        Set<String> current = readSeenSetFromDisk(context);
        if (current.contains(notifId)) return;
        List<String> list = new ArrayList<>(current);
        list.add(notifId);
        while (list.size() > 600) {
            list.remove(0);
        }
        try {
            File file = new File(context.getFilesDir(), FILE_SEEN_IDS);
            StringBuilder sb = new StringBuilder();
            for (String item : list) {
                sb.append(item).append('\n');
            }
            try (FileOutputStream fos = new FileOutputStream(file, false)) {
                fos.write(sb.toString().getBytes(StandardCharsets.UTF_8));
                fos.getFD().sync();
            }
        } catch (Exception ignored) {
        }
        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit().putStringSet(KEY_SEEN_IDS, new HashSet<>(list)).commit();
        } catch (Exception ignored) {
        }
    }

    /**
     * Reliably wakes the physical screen when a high-priority push notification arrives.
     * Uses SCREEN_BRIGHT_WAKE_LOCK | ACQUIRE_CAUSES_WAKEUP | ON_AFTER_RELEASE with fallback.
     * Note: PARTIAL_WAKE_LOCK cannot be combined with ACQUIRE_CAUSES_WAKEUP (throws IllegalArgumentException in Android).
     */
    public static void acquireScreenWakeLock(Context context, long timeoutMs) {
        if (context == null) return;
        try {
            PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
            if (pm == null) return;

            @SuppressWarnings("deprecation")
            int brightWakeFlags = PowerManager.SCREEN_BRIGHT_WAKE_LOCK
                    | PowerManager.ACQUIRE_CAUSES_WAKEUP
                    | PowerManager.ON_AFTER_RELEASE;

            PowerManager.WakeLock wakeLock = null;
            try {
                wakeLock = pm.newWakeLock(brightWakeFlags, "tibyan:screen_wake_bright");
            } catch (Exception e) {
                // Fallback for devices restricting SCREEN_BRIGHT_WAKE_LOCK
                @SuppressWarnings("deprecation")
                int fullWakeFlags = PowerManager.FULL_WAKE_LOCK
                        | PowerManager.ACQUIRE_CAUSES_WAKEUP
                        | PowerManager.ON_AFTER_RELEASE;
                try {
                    wakeLock = pm.newWakeLock(fullWakeFlags, "tibyan:screen_wake_full");
                } catch (Exception ignored) {
                }
            }

            if (wakeLock != null) {
                wakeLock.setReferenceCounted(false);
                wakeLock.acquire(Math.max(timeoutMs, 5000L));
            }
        } catch (Exception ignored) {
        }
    }

    public static void showHeadsUpNotification(
            final Context context,
            final String notifId,
            final String title,
            final String body,
            final String targetUrl
    ) {
        if (context == null) return;
        final Context appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;
        createNotificationChannels(appCtx);

        if (notifId != null && !notifId.startsWith("test-") && isNotificationSeen(appCtx, notifId)) {
            return;
        }
        if (notifId != null) {
            markNotificationSeen(appCtx, notifId);
        }

        // 1. Wake the physical screen immediately
        acquireScreenWakeLock(appCtx, 10000L);

        Runnable postTask = new Runnable() {
            @Override
            public void run() {
                try {
                    // Check screen interactivity and keyguard state
                    PowerManager pm = (PowerManager) appCtx.getSystemService(Context.POWER_SERVICE);
                    boolean isInteractive = true;
                    if (pm != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.KITKAT_WATCH) {
                        isInteractive = pm.isInteractive();
                    }

                    KeyguardManager km = (KeyguardManager) appCtx.getSystemService(Context.KEYGUARD_SERVICE);
                    boolean isKeyguardLocked = false;
                    if (km != null) {
                        isKeyguardLocked = km.isKeyguardLocked();
                    }

                    Intent intent = new Intent(appCtx, MainActivity.class);
                    intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
                    if (targetUrl != null && !targetUrl.isEmpty()) {
                        intent.putExtra("target_url", targetUrl);
                    }

                    int requestCode = notifId != null
                            ? Math.abs(notifId.hashCode())
                            : (int) (System.currentTimeMillis() & 0xfffffff);
                    int flags = PendingIntent.FLAG_UPDATE_CURRENT;
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                        flags |= PendingIntent.FLAG_IMMUTABLE;
                    }
                    PendingIntent pendingIntent = PendingIntent.getActivity(appCtx, requestCode, intent, flags);

                    Uri defaultSoundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
                    int smallIcon = appCtx.getApplicationInfo().icon;
                    if (smallIcon == 0) {
                        smallIcon = android.R.drawable.ic_dialog_info;
                    }

                    NotificationCompat.Builder builder = new NotificationCompat.Builder(appCtx, CHANNEL_ID_URGENT)
                            .setSmallIcon(smallIcon)
                            .setContentTitle(title != null && !title.isEmpty() ? title : "Tibyan Employee Hub")
                            .setContentText(body != null && !body.isEmpty() ? body : "Anda memiliki notifikasi baru")
                            .setStyle(new NotificationCompat.BigTextStyle().bigText(body != null ? body : ""))
                            .setDefaults(NotificationCompat.DEFAULT_ALL)
                            .setSound(defaultSoundUri)
                            .setVibrate(new long[]{0, 350, 120, 350, 120, 400})
                            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                            .setAutoCancel(true)
                            .setContentIntent(pendingIntent);

                    if (!isInteractive) {
                        // When screen is sleeping/locked:
                        // Trigger Full-Screen Intent to TibyanWakeScreenActivity to light up the display cleanly on the lockscreen.
                        // CATEGORY_CALL + PRIORITY_MAX guarantees OEM WindowManager treats it as an urgent display wake event.
                        Intent wakeIntent = new Intent(appCtx, TibyanWakeScreenActivity.class);
                        wakeIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION);
                        PendingIntent wakePendingIntent = PendingIntent.getActivity(appCtx, requestCode + 1, wakeIntent, flags);

                        builder.setFullScreenIntent(wakePendingIntent, true)
                                .setPriority(NotificationCompat.PRIORITY_MAX)
                                .setCategory(NotificationCompat.CATEGORY_MESSAGE);
                    } else {
                        builder.setPriority(NotificationCompat.PRIORITY_HIGH)
                                .setCategory(NotificationCompat.CATEGORY_MESSAGE);
                    }

                    final NotificationManager manager = (NotificationManager) appCtx.getSystemService(Context.NOTIFICATION_SERVICE);
                    if (manager != null) {
                        manager.notify(requestCode, builder.build());

                        // Auto-demote to shade ONLY if the user is already actively using the phone unlocked.
                        // Never demote while the phone is locked or sleeping!
                        if (isInteractive && !isKeyguardLocked) {
                            final int activeCode = requestCode;
                            final String finalTitle = title != null && !title.isEmpty() ? title : "Tibyan Employee Hub";
                            final String finalBody = body != null && !body.isEmpty() ? body : "Anda memiliki notifikasi baru";
                            final int finalSmallIcon = smallIcon;
                            final PendingIntent finalPendingIntent = pendingIntent;
                            final long postedWhen = System.currentTimeMillis();

                            new Handler(Looper.getMainLooper()).postDelayed(new Runnable() {
                                @Override
                                public void run() {
                                    demoteHeadsUpToShade(
                                            appCtx,
                                            manager,
                                            activeCode,
                                            finalTitle,
                                            finalBody,
                                            finalPendingIntent,
                                            finalSmallIcon,
                                            postedWhen
                                    );
                                }
                            }, 5000L);
                        }
                    }
                } catch (Exception ignored) {
                }
            }
        };

        if (Looper.myLooper() == Looper.getMainLooper()) {
            postTask.run();
        } else {
            new Handler(Looper.getMainLooper()).post(postTask);
        }
    }

    /**
     * Silently demotes an active heads-up notification into the notification shade after 5 seconds,
     * ensuring the pop-up banner closes automatically without disappearing from the drawer.
     * Guarded so it never runs when the device is locked or the screen is sleeping.
     */
    private static void demoteHeadsUpToShade(
            Context context,
            NotificationManager manager,
            int requestCode,
            String title,
            String body,
            PendingIntent pendingIntent,
            int smallIcon,
            long postedWhen
    ) {
        if (context == null || manager == null) return;
        try {
            // Guard: Never demote if the device is sleeping or keyguard is locked
            PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
            if (pm != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.KITKAT_WATCH && !pm.isInteractive()) {
                return;
            }
            KeyguardManager km = (KeyguardManager) context.getSystemService(Context.KEYGUARD_SERVICE);
            if (km != null && km.isKeyguardLocked()) {
                return;
            }

            // If the user already clicked or swiped away the notification, do nothing
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                android.service.notification.StatusBarNotification[] active = manager.getActiveNotifications();
                boolean stillActive = false;
                if (active != null) {
                    for (android.service.notification.StatusBarNotification sbn : active) {
                        if (sbn.getId() == requestCode) {
                            stillActive = true;
                            break;
                        }
                    }
                }
                if (!stillActive) return;
            }

            // Re-post quietly on CHANNEL_ID_SHADE with IMPORTANCE_DEFAULT and no alert
            NotificationCompat.Builder shadeBuilder = new NotificationCompat.Builder(context, CHANNEL_ID_SHADE)
                    .setSmallIcon(smallIcon)
                    .setContentTitle(title)
                    .setContentText(body)
                    .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                    .setPriority(NotificationCompat.PRIORITY_DEFAULT)
                    .setCategory(NotificationCompat.CATEGORY_MESSAGE)
                    .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                    .setAutoCancel(true)
                    .setOnlyAlertOnce(true)
                    .setSilent(true)
                    .setWhen(postedWhen)
                    .setContentIntent(pendingIntent);

            manager.notify(requestCode, shadeBuilder.build());
        } catch (Exception ignored) {
        }
    }
}
