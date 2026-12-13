package id.sch.attibyan.employeehub;

import android.Manifest;
import android.app.ActivityOptions;
import android.app.KeyguardManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.res.AssetFileDescriptor;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.os.UserManager;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ThreadFactory;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONObject;

public class TibyanNotificationHelper {
    public static final String SOUND_VARIANT_LEAVE_1 = "leave_stage_1";
    public static final String SOUND_VARIANT_LEAVE_2 = "leave_stage_2";
    public static final String SOUND_VARIANT_LEAVE_3 = "leave_stage_3";
    public static final String SOUND_VARIANT_LEAVE_4 = "leave_stage_4";
    public static final String SOUND_VARIANT_ANNOUNCEMENT = "announcement";
    public static final String SOUND_VARIANT_GENERAL = "general";

    public static final String CHANNEL_ID_LEAVE_STAGE_1 = "tibyan_cuti_tahap_1_v1";
    public static final String CHANNEL_ID_LEAVE_STAGE_2 = "tibyan_cuti_tahap_2_v1";
    public static final String CHANNEL_ID_LEAVE_STAGE_3 = "tibyan_cuti_tahap_3_v1";
    public static final String CHANNEL_ID_LEAVE_STAGE_4 = "tibyan_cuti_tahap_4_v1";
    public static final String CHANNEL_ID_ANNOUNCEMENT = "tibyan_pengumuman_v1";
    public static final String CHANNEL_ID_GENERAL = "tibyan_notifikasi_umum_v1";

    public static final String CHANNEL_ID_URGENT = CHANNEL_ID_GENERAL;
    public static final String CHANNEL_NAME_URGENT = "Notifikasi Umum & Penting (Tibyan Employee Hub)";
    public static final String CHANNEL_ID_SHADE = "tibyan_shade_silent_v2";
    public static final String CHANNEL_NAME_SHADE = "Notifikasi Riwayat (Tibyan Employee Hub)";
    public static final String CHANNEL_ID_SERVICE = "tibyan_bg_service_v1";
    public static final String CHANNEL_NAME_SERVICE = "Layanan Sinkronisasi Latar Belakang";
    public static final String CHANNEL_ID_SERVICE_ACTIVE = "tibyan_bg_realtime_v2";
    public static final String CHANNEL_NAME_SERVICE_ACTIVE = "Layanan Notifikasi Real-Time";
    public static final String PREFS_NAME = "tibyan_push_prefs";
    public static final String KEY_SEEN_IDS = "seen_notification_ids";
    public static final long HEADS_UP_RETRACT_DELAY_MS = 2500L;
    private static final long AUDIO_PLAYER_MAX_LIFETIME_MS = 15000L;
    private static final int RETRACT_MAX_LOCKED_ATTEMPTS = 12;

    private static final Pattern DEDUP_STEP_PATTERN = Pattern.compile(":step-([1-4])(?::|$)");
    private static final Pattern TEXT_STAGE_PATTERN = Pattern.compile("\\b(?:tahap|step)(?:\\s+ke)?\\s*[-:#]?\\s*([1-4])\\b");
    private static final Pattern NON_APPROVAL_LEAVE_PATTERN = Pattern.compile(
            "\\b(ditolak|tidak disetujui|antrean|menunggu persetujuan|permohonan cuti terkirim|pengajuan cuti baru)\\b"
    );

    private static final ScheduledExecutorService RETRACT_SCHEDULER =
            Executors.newSingleThreadScheduledExecutor(new ThreadFactory() {
                @Override
                public Thread newThread(Runnable r) {
                    Thread t = new Thread(r, "tibyan-hud-retract");
                    t.setDaemon(true);
                    return t;
                }
            });

    private static final ExecutorService DISK_IO_EXECUTOR =
            Executors.newSingleThreadExecutor(new ThreadFactory() {
                @Override
                public Thread newThread(Runnable r) {
                    Thread t = new Thread(r, "tibyan-notif-disk-io");
                    t.setDaemon(true);
                    return t;
                }
            });

    private static final String FILE_USER_CONTEXT = "tibyan_user_context.json";
    private static final String FILE_SEEN_IDS = "tibyan_seen_ids.txt";
    private static final String FILE_SEEN_INIT = "tibyan_seen_init.flag";
    private static final String PREF_FIRST_CONTEXT_SYNCED_MS = "first_context_synced_at_ms_v1";
    private static final String DIRECT_BOOT_PREFS_NAME = "tibyan_direct_boot_prefs";
    private static final String KEY_DIRECT_BOOT_SESSION_ACTIVE = "has_active_session_v1";
    private static final String KEY_LAST_BOOT_RECOVERY_MS = "last_boot_recovery_at_ms_v1";
    private static final String ANDROID_KEYSTORE_PROVIDER = "AndroidKeyStore";
    private static final String CONTEXT_KEY_ALIAS = "tibyan_push_context_aes256_v1";
    private static final String ENCRYPTED_CONTEXT_PREFIX = "ENC_V1:";
    private static final Object KEYSTORE_LOCK = new Object();

    private static final Object CONTEXT_LOAD_LOCK = new Object();
    private static final Object SEEN_LOAD_LOCK = new Object();
    private static final Object SCREEN_WAKELOCK_LOCK = new Object();
    private static final Set<String> CACHED_SEEN_IDS =
            Collections.synchronizedSet(new LinkedHashSet<String>());

    private static volatile String cachedMemoryContext = null;
    private static volatile boolean sContextLoaded = false;
    private static volatile boolean sSeenIdsLoaded = false;
    private static volatile Boolean sInitialSeedDone = null;
    private static volatile boolean sServiceNotificationPurged = false;
    private static volatile boolean sChannelsCreated = false;
    private static volatile long sFirstContextSyncedAtMs = 0L;
    private static volatile PowerManager.WakeLock sScreenWakeLock = null;
    private static volatile PowerManager.WakeLock sFallbackFullWakeLock = null;
    private static final long CHIME_COOLDOWN_MS = 1200L;
    private static volatile long sLastChimePlayedAtMs = 0L;

    /** O(1) non-blocking check for active user context without performing disk I/O on the main thread. */
    public static boolean hasUserContextFast(Context context) {
        String mem = cachedMemoryContext;
        if (mem != null && !mem.isEmpty()) {
            return true;
        }
        return false;
    }

    public static String resolveNotificationSoundVariant(
            String notifId,
            String title,
            String body,
            String eventType,
            String deduplicationKey,
            String explicitVariant
    ) {
        String explicit = explicitVariant != null ? explicitVariant.trim().toLowerCase(Locale.US) : "";
        if (SOUND_VARIANT_LEAVE_1.equals(explicit)
                || SOUND_VARIANT_LEAVE_2.equals(explicit)
                || SOUND_VARIANT_LEAVE_3.equals(explicit)
                || SOUND_VARIANT_LEAVE_4.equals(explicit)
                || SOUND_VARIANT_ANNOUNCEMENT.equals(explicit)
                || SOUND_VARIANT_GENERAL.equals(explicit)) {
            return explicit;
        }

        String ev = eventType != null ? eventType.trim().toLowerCase(Locale.US) : "";
        String dedup = deduplicationKey != null ? deduplicationKey.trim().toLowerCase(Locale.US) : "";
        String lowerTitle = title != null ? title.trim().toLowerCase(Locale.US) : "";
        String lowerBody = body != null ? body.trim().toLowerCase(Locale.US) : "";
        String combined = lowerTitle + " " + lowerBody;

        boolean nonApprovalText = NON_APPROVAL_LEAVE_PATTERN.matcher(combined).find();
        if (!"leave.submitted".equals(ev) && !"leave.rejected".equals(ev) && !nonApprovalText) {
            boolean isLeaveApproval = "leave.approved".equals(ev)
                    || dedup.startsWith("leave.approved:")
                    || (combined.contains("cuti") && combined.contains("disetujui"));
            if (isLeaveApproval) {
                String stageDigit = null;
                Matcher mDedup = DEDUP_STEP_PATTERN.matcher(dedup);
                if (mDedup.find()) {
                    stageDigit = mDedup.group(1);
                } else {
                    Matcher mTitle = TEXT_STAGE_PATTERN.matcher(lowerTitle);
                    if (mTitle.find()) {
                        stageDigit = mTitle.group(1);
                    } else {
                        Matcher mBody = TEXT_STAGE_PATTERN.matcher(lowerBody);
                        if (mBody.find()) {
                            stageDigit = mBody.group(1);
                        }
                    }
                }
                if ("1".equals(stageDigit)) return SOUND_VARIANT_LEAVE_1;
                if ("2".equals(stageDigit)) return SOUND_VARIANT_LEAVE_2;
                if ("3".equals(stageDigit)) return SOUND_VARIANT_LEAVE_3;
                if ("4".equals(stageDigit)) return SOUND_VARIANT_LEAVE_4;
            }
        }

        if ("announcement.published".equals(ev)
                || ev.startsWith("announcement.")
                || dedup.startsWith("announcement.")
                || lowerTitle.startsWith("pengumuman")
                || lowerTitle.contains("pengumuman baru")) {
            return SOUND_VARIANT_ANNOUNCEMENT;
        }

        return SOUND_VARIANT_GENERAL;
    }

    public static int resolveRawSoundResId(String soundVariant) {
        if (SOUND_VARIANT_LEAVE_1.equals(soundVariant)) return R.raw.notif_cuti_tahap_1;
        if (SOUND_VARIANT_LEAVE_2.equals(soundVariant)) return R.raw.notif_cuti_tahap_2;
        if (SOUND_VARIANT_LEAVE_3.equals(soundVariant)) return R.raw.notif_cuti_tahap_3;
        if (SOUND_VARIANT_LEAVE_4.equals(soundVariant)) return R.raw.notif_cuti_tahap_4;
        if (SOUND_VARIANT_ANNOUNCEMENT.equals(soundVariant)) return R.raw.notif_pengumuman;
        return R.raw.notif_umum;
    }

    public static String resolveNotificationChannelId(String soundVariant) {
        if (SOUND_VARIANT_LEAVE_1.equals(soundVariant)) return CHANNEL_ID_LEAVE_STAGE_1;
        if (SOUND_VARIANT_LEAVE_2.equals(soundVariant)) return CHANNEL_ID_LEAVE_STAGE_2;
        if (SOUND_VARIANT_LEAVE_3.equals(soundVariant)) return CHANNEL_ID_LEAVE_STAGE_3;
        if (SOUND_VARIANT_LEAVE_4.equals(soundVariant)) return CHANNEL_ID_LEAVE_STAGE_4;
        if (SOUND_VARIANT_ANNOUNCEMENT.equals(soundVariant)) return CHANNEL_ID_ANNOUNCEMENT;
        return CHANNEL_ID_GENERAL;
    }

    public static Uri resolveCustomNotificationSoundUri(Context context) {
        return resolveCustomNotificationSoundUri(context, SOUND_VARIANT_GENERAL);
    }

    public static Uri resolveCustomNotificationSoundUri(Context context, String soundVariant) {
        if (context != null) {
            try {
                int resId = resolveRawSoundResId(soundVariant);
                if (resId != 0) {
                    return Uri.parse("android.resource://" + context.getPackageName() + "/" + resId);
                }
            } catch (Throwable ignored) {
            }
        }
        return RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
    }

    private static boolean channelUsesCustomSound(
            Context context,
            NotificationManager manager,
            String channelId,
            String soundVariant
    ) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || manager == null) {
            return false;
        }
        try {
            NotificationChannel existing = manager.getNotificationChannel(channelId);
            if (existing == null || existing.getSound() == null) {
                return false;
            }
            Uri expectedUri = resolveCustomNotificationSoundUri(context, soundVariant);
            return expectedUri != null && expectedUri.equals(existing.getSound());
        } catch (Exception ignored) {
            return false;
        }
    }

    public static void playDistinctiveNativeChime(final Context context) {
        playDistinctiveNativeChime(context, SOUND_VARIANT_GENERAL);
    }

    public static void playDistinctiveNativeChime(final Context context, final String soundVariant) {
        if (context == null) return;
        long now = System.currentTimeMillis();
        if (now - sLastChimePlayedAtMs < CHIME_COOLDOWN_MS) {
            return;
        }
        sLastChimePlayedAtMs = now;

        final Context appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;
        DISK_IO_EXECUTOR.execute(new Runnable() {
            @Override
            public void run() {
                MediaPlayer mp = null;
                AssetFileDescriptor afd = null;
                try {
                    AudioManager am = (AudioManager) appCtx.getSystemService(Context.AUDIO_SERVICE);
                    if (am != null && am.getRingerMode() != AudioManager.RINGER_MODE_NORMAL) {
                        return;
                    }
                    int rawResId = resolveRawSoundResId(soundVariant);
                    if (rawResId == 0) {
                        return;
                    }
                    afd = appCtx.getResources().openRawResourceFd(rawResId);
                    if (afd == null) {
                        return;
                    }

                    final MediaPlayer player = new MediaPlayer();
                    mp = player;
                    AudioAttributes attrs = new AudioAttributes.Builder()
                            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                            .setUsage(AudioAttributes.USAGE_NOTIFICATION_COMMUNICATION_INSTANT)
                            .build();
                    player.setAudioAttributes(attrs);
                    player.setDataSource(afd.getFileDescriptor(), afd.getStartOffset(), afd.getLength());
                    player.setLooping(false);
                    player.setOnCompletionListener(new MediaPlayer.OnCompletionListener() {
                        @Override
                        public void onCompletion(MediaPlayer completed) {
                            try {
                                completed.release();
                            } catch (Exception ignored) {
                            }
                        }
                    });
                    player.setOnErrorListener(new MediaPlayer.OnErrorListener() {
                        @Override
                        public boolean onError(MediaPlayer errored, int what, int extra) {
                            try {
                                errored.release();
                            } catch (Exception ignored) {
                            }
                            return true;
                        }
                    });
                    player.prepare();
                    player.start();
                    mp = null; // Ownership transferred to listeners + safety timer

                    try {
                        RETRACT_SCHEDULER.schedule(new Runnable() {
                            @Override
                            public void run() {
                                try {
                                    player.release();
                                } catch (Exception ignored) {
                                }
                            }
                        }, AUDIO_PLAYER_MAX_LIFETIME_MS, TimeUnit.MILLISECONDS);
                    } catch (Exception ignored) {
                    }
                } catch (Throwable ignored) {
                    if (mp != null) {
                        try {
                            mp.release();
                        } catch (Exception ignoredRelease) {
                        }
                    }
                } finally {
                    if (afd != null) {
                        try {
                            afd.close();
                        } catch (Exception ignoredClose) {
                        }
                    }
                }
            }
        });
    }

    private static void registerHeadsUpChannel(
            NotificationManager manager,
            Context context,
            String channelId,
            String channelName,
            String description,
            String soundVariant,
            AudioAttributes audioAttributes
    ) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || manager == null) return;
        NotificationChannel ch = new NotificationChannel(
                channelId,
                channelName,
                NotificationManager.IMPORTANCE_HIGH
        );
        ch.setDescription(description);
        ch.enableLights(true);
        ch.enableVibration(true);
        ch.setVibrationPattern(new long[]{0, 350, 120, 350, 120, 400});
        ch.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
        ch.setShowBadge(true);
        ch.setSound(resolveCustomNotificationSoundUri(context, soundVariant), audioAttributes);
        ch.setBypassDnd(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ch.setAllowBubbles(true);
        }
        manager.createNotificationChannel(ch);
    }

    public static void createNotificationChannels(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager manager = context.getSystemService(NotificationManager.class);
            if (manager == null) return;
            if (sChannelsCreated) {
                try {
                    if (manager.getNotificationChannel(CHANNEL_ID_SERVICE_ACTIVE) != null
                            && manager.getNotificationChannel(CHANNEL_ID_GENERAL) != null) {
                        return;
                    }
                } catch (Throwable ignored) {
                }
            }

            AudioAttributes audioAttributes = new AudioAttributes.Builder()
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .setUsage(AudioAttributes.USAGE_NOTIFICATION_COMMUNICATION_INSTANT)
                    .build();

            registerHeadsUpChannel(
                    manager, context,
                    CHANNEL_ID_LEAVE_STAGE_1,
                    "Cuti Disetujui — Tahap 1",
                    "Ringtone khusus saat pengajuan cuti disetujui pada Tahap 1.",
                    SOUND_VARIANT_LEAVE_1,
                    audioAttributes
            );
            registerHeadsUpChannel(
                    manager, context,
                    CHANNEL_ID_LEAVE_STAGE_2,
                    "Cuti Disetujui — Tahap 2",
                    "Ringtone khusus saat pengajuan cuti disetujui pada Tahap 2.",
                    SOUND_VARIANT_LEAVE_2,
                    audioAttributes
            );
            registerHeadsUpChannel(
                    manager, context,
                    CHANNEL_ID_LEAVE_STAGE_3,
                    "Cuti Disetujui — Tahap 3",
                    "Ringtone khusus saat pengajuan cuti disetujui pada Tahap 3.",
                    SOUND_VARIANT_LEAVE_3,
                    audioAttributes
            );
            registerHeadsUpChannel(
                    manager, context,
                    CHANNEL_ID_LEAVE_STAGE_4,
                    "Cuti Disetujui — Tahap 4",
                    "Ringtone khusus saat pengajuan cuti disetujui pada Tahap 4.",
                    SOUND_VARIANT_LEAVE_4,
                    audioAttributes
            );
            registerHeadsUpChannel(
                    manager, context,
                    CHANNEL_ID_ANNOUNCEMENT,
                    "Pengumuman Resmi Yayasan",
                    "Ringtone khusus untuk setiap notifikasi pengumuman yayasan/cabang.",
                    SOUND_VARIANT_ANNOUNCEMENT,
                    audioAttributes
            );
            registerHeadsUpChannel(
                    manager, context,
                    CHANNEL_ID_GENERAL,
                    CHANNEL_NAME_URGENT,
                    "Ringtone notifikasi umum untuk izin, slip gaji, evaluasi, jadwal sholat, dan antrean persetujuan.",
                    SOUND_VARIANT_GENERAL,
                    audioAttributes
            );

            // 2. Silent notification shade channel (for auto-retract retention without lingering banner)
            NotificationChannel shadeChannel = new NotificationChannel(
                    CHANNEL_ID_SHADE,
                    CHANNEL_NAME_SHADE,
                    NotificationManager.IMPORTANCE_DEFAULT
            );
            shadeChannel.setDescription("Menyimpan notifikasi di laci notifikasi atas secara senyap setelah pop-up otomatis menutup.");
            shadeChannel.enableLights(false);
            shadeChannel.enableVibration(false);
            shadeChannel.setSound(null, null);
            shadeChannel.setBypassDnd(false);
            shadeChannel.setShowBadge(true);
            shadeChannel.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
            manager.createNotificationChannel(shadeChannel);

            // 3. Ultra-quiet IMPORTANCE_MIN channel for active Android 14-16 remoteMessaging Foreground Service
            //    (no sound, no vibration, no badge, hidden on lockscreen, keeps process unfrozen & eBPF sockets open)
            NotificationChannel fgChannel = new NotificationChannel(
                    CHANNEL_ID_SERVICE_ACTIVE,
                    CHANNEL_NAME_SERVICE_ACTIVE,
                    NotificationManager.IMPORTANCE_MIN
            );
            fgChannel.setDescription("Menjaga penerimaan notifikasi real-time di latar belakang, Recent Apps, dan saat layar terkunci tanpa suara atau pop-up.");
            fgChannel.enableLights(false);
            fgChannel.enableVibration(false);
            fgChannel.setSound(null, null);
            fgChannel.setBypassDnd(false);
            fgChannel.setShowBadge(false);
            fgChannel.setLockscreenVisibility(Notification.VISIBILITY_SECRET);
            manager.createNotificationChannel(fgChannel);

            // Delete legacy obsolete notification channels (never delete active CHANNEL_ID_SERVICE_ACTIVE or cancel active FGS ID 9901)
            try {
                manager.deleteNotificationChannel("tibyan_shade_silent_v1");
                manager.deleteNotificationChannel("tibyan_urgent_heads_up_v7");
                manager.deleteNotificationChannel("tibyan_urgent_heads_up_v6");
                manager.deleteNotificationChannel("tibyan_urgent_heads_up_v5");
                manager.deleteNotificationChannel("tibyan_urgent_heads_up_v2");
                manager.deleteNotificationChannel(CHANNEL_ID_SERVICE);
            } catch (Exception ignored) {
            }
            sChannelsCreated = true;
        }
    }

    /**
     * Builds the silent, low-profile IMPORTANCE_MIN Foreground Service notification required by
     * Android 14-16 (API 34-36) to keep TibyanPushService out of Cached App Freezer & eBPF network blocking.
     */
    public static Notification buildForegroundServiceNotification(Context context) {
        final Context appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;
        createNotificationChannels(appCtx);

        Intent intent = new Intent(appCtx, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent pendingIntent = PendingIntent.getActivity(appCtx, TibyanPushService.FOREGROUND_SERVICE_ID, intent, flags);

        return new NotificationCompat.Builder(appCtx, CHANNEL_ID_SERVICE_ACTIVE)
                .setSmallIcon(resolveNotificationSmallIcon(appCtx))
                .setContentTitle("Tibyan Employee Hub")
                .setContentText("Layanan notifikasi real-time aktif")
                .setPriority(NotificationCompat.PRIORITY_MIN)
                .setCategory(NotificationCompat.CATEGORY_SERVICE)
                .setVisibility(NotificationCompat.VISIBILITY_SECRET)
                .setOngoing(true)
                .setSilent(true)
                .setDefaults(0)
                .setSound(null)
                .setVibrate(null)
                .setShowWhen(false)
                .setOnlyAlertOnce(true)
                .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
                .setContentIntent(pendingIntent)
                .build();
    }

    /**
     * Cancels the Foreground Service notification (9901) on explicit logout / service teardown.
     */
    public static void purgeServiceNotification(Context context) {
        if (context == null) return;
        sServiceNotificationPurged = true;
        final Context appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;
        DISK_IO_EXECUTOR.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    NotificationManager manager = (NotificationManager) appCtx.getSystemService(Context.NOTIFICATION_SERVICE);
                    if (manager != null) {
                        manager.cancel(TibyanPushService.FOREGROUND_SERVICE_ID);
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                            manager.deleteNotificationChannel(CHANNEL_ID_SERVICE);
                        }
                    }
                } catch (Exception ignored) {
                }
            }
        });
    }

    private static String extractProfileKey(String rawJson) {
        if (rawJson == null || rawJson.isEmpty()) return "";
        try {
            JSONObject obj = new JSONObject(rawJson);
            String profileId = obj.optString("profileId", "").trim();
            if (!profileId.isEmpty()) return profileId.toLowerCase();
            return obj.optString("userId", "").trim().toLowerCase();
        } catch (Exception ignored) {
            return "";
        }
    }

    private static SecretKey getOrCreateContextSecretKey() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
            return null;
        }
        synchronized (KEYSTORE_LOCK) {
            try {
                KeyStore keyStore = KeyStore.getInstance(ANDROID_KEYSTORE_PROVIDER);
                keyStore.load(null);
                if (keyStore.containsAlias(CONTEXT_KEY_ALIAS)) {
                    KeyStore.Entry entry = keyStore.getEntry(CONTEXT_KEY_ALIAS, null);
                    if (entry instanceof KeyStore.SecretKeyEntry) {
                        return ((KeyStore.SecretKeyEntry) entry).getSecretKey();
                    }
                }
                KeyGenerator keyGenerator = KeyGenerator.getInstance(
                        KeyProperties.KEY_ALGORITHM_AES,
                        ANDROID_KEYSTORE_PROVIDER
                );
                KeyGenParameterSpec spec = new KeyGenParameterSpec.Builder(
                        CONTEXT_KEY_ALIAS,
                        KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
                )
                        .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                        .setKeySize(256)
                        .build();
                keyGenerator.init(spec);
                return keyGenerator.generateKey();
            } catch (Throwable ignored) {
                return null;
            }
        }
    }

    private static String encryptContextForStorage(String plaintext) {
        if (plaintext == null || plaintext.isEmpty()) return "";
        try {
            SecretKey key = getOrCreateContextSecretKey();
            if (key == null) return plaintext;
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key);
            byte[] iv = cipher.getIV();
            byte[] ciphertext = cipher.doFinal(plaintext.getBytes(StandardCharsets.UTF_8));
            return ENCRYPTED_CONTEXT_PREFIX
                    + Base64.encodeToString(iv, Base64.NO_WRAP)
                    + ":"
                    + Base64.encodeToString(ciphertext, Base64.NO_WRAP);
        } catch (Throwable ignored) {
            return plaintext;
        }
    }

    public static boolean isUserUnlocked(Context context) {
        if (context == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.N) {
            return true;
        }
        try {
            UserManager um = (UserManager) context.getSystemService(Context.USER_SERVICE);
            return um == null || um.isUserUnlocked();
        } catch (Throwable ignored) {
            return true;
        }
    }

    /**
     * Device-Protected Storage prefs (zero-PII, zero tokens): stores only boolean active-session readiness
     * and last post-reboot recovery timestamp so Direct Boot BFU can verify session existence safely.
     */
    private static SharedPreferences getDirectBootPrefs(Context context) {
        if (context == null) return null;
        try {
            Context appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;
            Context storageCtx = Build.VERSION.SDK_INT >= Build.VERSION_CODES.N
                    ? appCtx.createDeviceProtectedStorageContext()
                    : appCtx;
            return storageCtx.getSharedPreferences(DIRECT_BOOT_PREFS_NAME, Context.MODE_PRIVATE);
        } catch (Throwable ignored) {
            return null;
        }
    }

    public static boolean hasDeviceProtectedSessionFlag(Context context) {
        try {
            SharedPreferences prefs = getDirectBootPrefs(context);
            return prefs != null && prefs.getBoolean(KEY_DIRECT_BOOT_SESSION_ACTIVE, false);
        } catch (Throwable ignored) {
            return false;
        }
    }

    public static void setDeviceProtectedSessionFlag(Context context, boolean active) {
        try {
            SharedPreferences prefs = getDirectBootPrefs(context);
            if (prefs != null) {
                prefs.edit().putBoolean(KEY_DIRECT_BOOT_SESSION_ACTIVE, active).apply();
            }
        } catch (Throwable ignored) {
        }
    }

    public static void recordBootRecoveryTimestamp(Context context) {
        try {
            SharedPreferences prefs = getDirectBootPrefs(context);
            if (prefs != null) {
                prefs.edit().putLong(KEY_LAST_BOOT_RECOVERY_MS, System.currentTimeMillis()).apply();
            }
        } catch (Throwable ignored) {
        }
    }

    public static long getLastBootRecoveryAtMs(Context context) {
        try {
            SharedPreferences prefs = getDirectBootPrefs(context);
            return prefs != null ? prefs.getLong(KEY_LAST_BOOT_RECOVERY_MS, 0L) : 0L;
        } catch (Throwable ignored) {
            return 0L;
        }
    }

    private static String decryptContextFromStorage(String stored) {
        if (stored == null) return null;
        String trimmed = stored.trim();
        if (trimmed.isEmpty()) return null;
        if (!trimmed.startsWith(ENCRYPTED_CONTEXT_PREFIX)) {
            // Backward-compatible transparent read for pre-upgrade plaintext context
            return trimmed;
        }
        int maxAttempts = Looper.myLooper() != Looper.getMainLooper() ? 2 : 1;
        String payload = trimmed.substring(ENCRYPTED_CONTEXT_PREFIX.length());
        int sep = payload.indexOf(':');
        if (sep <= 0 || sep >= payload.length() - 1) return null;
        byte[] iv;
        byte[] ciphertext;
        try {
            iv = Base64.decode(payload.substring(0, sep), Base64.NO_WRAP);
            ciphertext = Base64.decode(payload.substring(sep + 1), Base64.NO_WRAP);
        } catch (Throwable ignored) {
            return null;
        }
        for (int attempt = 1; attempt <= maxAttempts; attempt++) {
            try {
                SecretKey key = getOrCreateContextSecretKey();
                if (key != null) {
                    Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                    cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, iv));
                    byte[] plain = cipher.doFinal(ciphertext);
                    return new String(plain, StandardCharsets.UTF_8);
                }
            } catch (Throwable ignored) {
            }
            if (attempt < maxAttempts) {
                try {
                    Thread.sleep(200L);
                } catch (InterruptedException ie) {
                    Thread.currentThread().interrupt();
                    break;
                }
            }
        }
        return null;
    }

    /**
     * Non-blocking cross-process user context persistence (O(1) RAM cache + Keystore AES-256-GCM disk flush).
     */
    public static void writeUserContext(Context context, final String jsonContext) {
        if (context == null || jsonContext == null || jsonContext.isEmpty()) return;
        final Context appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;
        String currentCtx = cachedMemoryContext;
        if (currentCtx == null && !sContextLoaded) {
            currentCtx = readUserContext(appCtx);
        }
        String prevProfileKey = extractProfileKey(currentCtx);
        String nextProfileKey = extractProfileKey(jsonContext);
        final boolean resetInitFlag =
                !prevProfileKey.isEmpty() && !nextProfileKey.isEmpty() && !prevProfileKey.equals(nextProfileKey);

        if (resetInitFlag) {
            sInitialSeedDone = Boolean.FALSE;
            sFirstContextSyncedAtMs = System.currentTimeMillis();
        } else if (sFirstContextSyncedAtMs == 0L) {
            long existingFirstSync = getFirstContextSyncedAtMs(appCtx);
            sFirstContextSyncedAtMs = existingFirstSync > 0L ? existingFirstSync : System.currentTimeMillis();
        }
        final long persistedFirstSyncMs = sFirstContextSyncedAtMs;
        cachedMemoryContext = jsonContext;
        sContextLoaded = true;

        DISK_IO_EXECUTOR.execute(new Runnable() {
            @Override
            public void run() {
                setDeviceProtectedSessionFlag(appCtx, true);
                String encryptedPayload = encryptContextForStorage(jsonContext);
                try {
                    SharedPreferences prefs = appCtx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
                    SharedPreferences.Editor ed = prefs.edit()
                            .putString(TibyanNotificationPoller.KEY_USER_CONTEXT, encryptedPayload);
                    if (resetInitFlag || prefs.getLong(PREF_FIRST_CONTEXT_SYNCED_MS, 0L) == 0L) {
                        ed.putLong(PREF_FIRST_CONTEXT_SYNCED_MS, persistedFirstSyncMs);
                    }
                    ed.apply();
                } catch (Exception ignored) {
                }
                if (resetInitFlag) {
                    try {
                        File initFlag = new File(appCtx.getFilesDir(), FILE_SEEN_INIT);
                        if (initFlag.exists()) {
                            //noinspection ResultOfMethodCallIgnored
                            initFlag.delete();
                        }
                    } catch (Exception ignored) {
                    }
                }
                try {
                    File dir = appCtx.getFilesDir();
                    if (dir != null && !dir.exists()) {
                        //noinspection ResultOfMethodCallIgnored
                        dir.mkdirs();
                    }
                    File file = new File(dir, FILE_USER_CONTEXT);
                    try (FileOutputStream fos = new FileOutputStream(file, false)) {
                        fos.write(encryptedPayload.getBytes(StandardCharsets.UTF_8));
                        fos.flush();
                    }
                } catch (Exception ignored) {
                }
            }
        });
    }

    public static String readUserContext(Context context) {
        String mem = cachedMemoryContext;
        if (mem != null && !mem.isEmpty()) {
            return mem;
        }
        if (sContextLoaded || context == null) {
            return mem;
        }
        if (!isUserUnlocked(context)) {
            // Device is still in Direct Boot (Before First Unlock); do NOT latch sContextLoaded = true.
            return null;
        }

        final Context appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;
        synchronized (CONTEXT_LOAD_LOCK) {
            mem = cachedMemoryContext;
            if (mem != null && !mem.isEmpty()) {
                return mem;
            }
            if (sContextLoaded) {
                return mem;
            }
            if (!isUserUnlocked(appCtx)) {
                return null;
            }

            boolean sawStoredBlob = false;
            boolean hadReadOrDecryptFailure = false;

            try {
                File file = new File(appCtx.getFilesDir(), FILE_USER_CONTEXT);
                if (file.exists() && file.length() > 0) {
                    sawStoredBlob = true;
                    StringBuilder sb = new StringBuilder();
                    try (BufferedReader reader = new BufferedReader(
                            new InputStreamReader(new FileInputStream(file), StandardCharsets.UTF_8))) {
                        String line;
                        while ((line = reader.readLine()) != null) {
                            sb.append(line);
                        }
                    }
                    String decrypted = decryptContextFromStorage(sb.toString());
                    if (decrypted != null && !decrypted.isEmpty()) {
                        cachedMemoryContext = decrypted;
                        sContextLoaded = true;
                        setDeviceProtectedSessionFlag(appCtx, true);
                        return decrypted;
                    }
                    hadReadOrDecryptFailure = true;
                }
            } catch (Throwable ignored) {
                hadReadOrDecryptFailure = true;
            }

            try {
                SharedPreferences prefs = appCtx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
                String prefRaw = prefs.getString(TibyanNotificationPoller.KEY_USER_CONTEXT, null);
                if (prefRaw != null && !prefRaw.trim().isEmpty()) {
                    sawStoredBlob = true;
                    String decryptedPref = decryptContextFromStorage(prefRaw);
                    if (decryptedPref != null && !decryptedPref.isEmpty()) {
                        cachedMemoryContext = decryptedPref;
                        sContextLoaded = true;
                        setDeviceProtectedSessionFlag(appCtx, true);
                        return decryptedPref;
                    }
                    hadReadOrDecryptFailure = true;
                }
            } catch (Throwable ignored) {
                hadReadOrDecryptFailure = true;
            }

            // Latch sContextLoaded ONLY when storage was genuinely readable and empty.
            if (!hadReadOrDecryptFailure && !sawStoredBlob) {
                sContextLoaded = true;
            }
            return null;
        }
    }

    public static long getFirstContextSyncedAtMs(Context context) {
        if (sFirstContextSyncedAtMs > 0L) {
            return sFirstContextSyncedAtMs;
        }
        if (context == null) return 0L;
        try {
            Context appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;
            SharedPreferences prefs = appCtx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            long stored = prefs.getLong(PREF_FIRST_CONTEXT_SYNCED_MS, 0L);
            if (stored > 0L) {
                sFirstContextSyncedAtMs = stored;
            }
            return stored;
        } catch (Throwable ignored) {
            return 0L;
        }
    }

    public static void clearUserContext(Context context) {
        cachedMemoryContext = null;
        sContextLoaded = true;
        sInitialSeedDone = Boolean.FALSE;
        sFirstContextSyncedAtMs = 0L;
        if (context == null) return;
        final Context appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;
        try {
            SharedPreferences prefs = appCtx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit()
                    .remove(TibyanNotificationPoller.KEY_USER_CONTEXT)
                    .remove(PREF_FIRST_CONTEXT_SYNCED_MS)
                    .apply();
        } catch (Exception ignored) {
        }
        DISK_IO_EXECUTOR.execute(new Runnable() {
            @Override
            public void run() {
                setDeviceProtectedSessionFlag(appCtx, false);
                try {
                    File file = new File(appCtx.getFilesDir(), FILE_USER_CONTEXT);
                    if (file.exists()) {
                        //noinspection ResultOfMethodCallIgnored
                        file.delete();
                    }
                    File initFlag = new File(appCtx.getFilesDir(), FILE_SEEN_INIT);
                    if (initFlag.exists()) {
                        //noinspection ResultOfMethodCallIgnored
                        initFlag.delete();
                    }
                } catch (Exception ignored) {
                }
            }
        });
    }

    public static boolean isInitialSeedDone(Context context) {
        Boolean cached = sInitialSeedDone;
        if (cached != null) {
            return cached.booleanValue();
        }
        if (context == null) return false;
        try {
            boolean exists = new File(context.getFilesDir(), FILE_SEEN_INIT).exists();
            sInitialSeedDone = Boolean.valueOf(exists);
            return exists;
        } catch (Exception ignored) {
            return false;
        }
    }

    public static void markInitialSeedDone(Context context) {
        if (Boolean.TRUE.equals(sInitialSeedDone) || context == null) return;
        sInitialSeedDone = Boolean.TRUE;
        final Context appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;
        DISK_IO_EXECUTOR.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    File file = new File(appCtx.getFilesDir(), FILE_SEEN_INIT);
                    if (!file.exists()) {
                        try (FileOutputStream fos = new FileOutputStream(file, false)) {
                            fos.write("1".getBytes(StandardCharsets.UTF_8));
                            fos.flush();
                        }
                    }
                } catch (Exception ignored) {
                }
            }
        });
    }

    private static Set<String> readSeenIdsSnapshotFromDisk(Context appCtx) {
        Set<String> loaded = new LinkedHashSet<>();
        if (appCtx == null) return loaded;
        try {
            File file = new File(appCtx.getFilesDir(), FILE_SEEN_IDS);
            if (file.exists()) {
                try (BufferedReader reader = new BufferedReader(
                        new InputStreamReader(new FileInputStream(file), StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = reader.readLine()) != null) {
                        String trimmed = line.trim();
                        if (!trimmed.isEmpty()) loaded.add(trimmed);
                    }
                }
            }
        } catch (Exception ignored) {
        }
        try {
            SharedPreferences prefs = appCtx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            Set<String> prefSet = prefs.getStringSet(KEY_SEEN_IDS, null);
            if (prefSet != null) loaded.addAll(prefSet);
        } catch (Exception ignored) {
        }
        return loaded;
    }

    public static void reloadSeenIdsFromDisk(Context context) {
        if (context == null) return;
        final Context appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;
        synchronized (SEEN_LOAD_LOCK) {
            Set<String> loaded = readSeenIdsSnapshotFromDisk(appCtx);
            synchronized (CACHED_SEEN_IDS) {
                CACHED_SEEN_IDS.addAll(loaded);
                while (CACHED_SEEN_IDS.size() > 600) {
                    Iterator<String> it = CACHED_SEEN_IDS.iterator();
                    if (it.hasNext()) {
                        it.next();
                        it.remove();
                    } else {
                        break;
                    }
                }
            }
            sSeenIdsLoaded = true;
        }
    }

    private static void ensureSeenLoaded(Context context) {
        if (sSeenIdsLoaded || context == null) return;
        final Context appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;
        synchronized (SEEN_LOAD_LOCK) {
            if (sSeenIdsLoaded) return;
            Set<String> loaded = readSeenIdsSnapshotFromDisk(appCtx);
            synchronized (CACHED_SEEN_IDS) {
                CACHED_SEEN_IDS.addAll(loaded);
            }
            sSeenIdsLoaded = true;
        }
    }

    public static boolean isNotificationSeen(Context context, String notifId) {
        if (notifId == null || notifId.isEmpty()) return false;
        if (notifId.startsWith("test-")) return false;
        ensureSeenLoaded(context);
        synchronized (CACHED_SEEN_IDS) {
            return CACHED_SEEN_IDS.contains(notifId);
        }
    }

    private static void writeSeenIdsToDisk(final Context appCtx, final List<String> snapshot, boolean synchronous) {
        if (appCtx == null || snapshot == null) return;
        try {
            SharedPreferences prefs = appCtx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit().putStringSet(KEY_SEEN_IDS, new HashSet<>(snapshot)).apply();
        } catch (Exception ignored) {
        }
        Runnable fileWriteTask = new Runnable() {
            @Override
            public void run() {
                try {
                    File file = new File(appCtx.getFilesDir(), FILE_SEEN_IDS);
                    StringBuilder sb = new StringBuilder();
                    for (String item : snapshot) {
                        sb.append(item).append('\n');
                    }
                    try (FileOutputStream fos = new FileOutputStream(file, false)) {
                        fos.write(sb.toString().getBytes(StandardCharsets.UTF_8));
                        fos.flush();
                    }
                } catch (Exception ignored) {
                }
            }
        };
        if (synchronous) {
            fileWriteTask.run();
        } else {
            DISK_IO_EXECUTOR.execute(fileWriteTask);
        }
    }

    public static void markNotificationSeen(Context context, String notifId) {
        if (notifId == null || notifId.isEmpty() || notifId.startsWith("test-")) return;
        markNotificationsSeenBatch(context, Collections.singletonList(notifId));
    }

    public static void markNotificationsSeenBatch(Context context, Collection<String> notifIds) {
        if (context == null || notifIds == null || notifIds.isEmpty()) return;
        ensureSeenLoaded(context);
        final List<String> snapshot;
        boolean addedAny = false;
        synchronized (CACHED_SEEN_IDS) {
            for (String rawId : notifIds) {
                if (rawId == null || rawId.isEmpty() || rawId.startsWith("test-")) continue;
                if (CACHED_SEEN_IDS.add(rawId)) {
                    addedAny = true;
                }
            }
            if (!addedAny) return;
            while (CACHED_SEEN_IDS.size() > 600) {
                Iterator<String> it = CACHED_SEEN_IDS.iterator();
                if (it.hasNext()) {
                    it.next();
                    it.remove();
                } else {
                    break;
                }
            }
            snapshot = new ArrayList<>(CACHED_SEEN_IDS);
        }

        final Context appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;
        boolean offMainThread = Looper.myLooper() != Looper.getMainLooper();
        writeSeenIdsToDisk(appCtx, snapshot, offMainThread);
    }

    /**
     * Reliably wakes the physical screen when a high-priority push notification arrives.
     * Holds a static WakeLock reference under SCREEN_WAKELOCK_LOCK so ART GC cannot prematurely
     * finalize and release the screen wakeup before the timeout expires.
     * Uses SCREEN_BRIGHT_WAKE_LOCK | ACQUIRE_CAUSES_WAKEUP | ON_AFTER_RELEASE with fallback.
     * Note: PARTIAL_WAKE_LOCK cannot be combined with ACQUIRE_CAUSES_WAKEUP (throws IllegalArgumentException in Android).
     */
    public static void acquireScreenWakeLock(Context context, long timeoutMs) {
        if (context == null) return;
        synchronized (SCREEN_WAKELOCK_LOCK) {
            try {
                PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
                if (pm == null) return;

                long safeDurationMs = Math.max(timeoutMs, 5000L);

                if (sScreenWakeLock == null) {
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
                        sScreenWakeLock = wakeLock;
                    }
                }

                if (sScreenWakeLock != null) {
                    // Android PowerManagerService only wakes a sleeping screen on NOT_HELD -> HELD transition.
                    // Release any currently held lease first so back-to-back notifications re-trigger wakeup.
                    if (sScreenWakeLock.isHeld()) {
                        try {
                            sScreenWakeLock.release();
                        } catch (Exception ignored) {
                        }
                    }
                    sScreenWakeLock.acquire(safeDurationMs);
                }

                // Secondary FULL_WAKE_LOCK pulse if primary transition left screen non-interactive
                boolean stillAsleep = Build.VERSION.SDK_INT >= Build.VERSION_CODES.KITKAT_WATCH && !pm.isInteractive();
                if (stillAsleep) {
                    if (sFallbackFullWakeLock == null) {
                        @SuppressWarnings("deprecation")
                        int fullPulseFlags = PowerManager.FULL_WAKE_LOCK
                                | PowerManager.ACQUIRE_CAUSES_WAKEUP
                                | PowerManager.ON_AFTER_RELEASE;
                        try {
                            PowerManager.WakeLock fullPulseLock = pm.newWakeLock(fullPulseFlags, "tibyan:screen_wake_pulse");
                            fullPulseLock.setReferenceCounted(false);
                            sFallbackFullWakeLock = fullPulseLock;
                        } catch (Exception ignored) {
                        }
                    }
                    if (sFallbackFullWakeLock != null) {
                        if (sFallbackFullWakeLock.isHeld()) {
                            try {
                                sFallbackFullWakeLock.release();
                            } catch (Exception ignored) {
                            }
                        }
                        sFallbackFullWakeLock.acquire(5000L);
                    }
                }
            } catch (Exception ignored) {
            }
        }
    }

    public static boolean areNotificationsEnabled(Context context) {
        if (context == null) return false;
        Context appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;
        if (Build.VERSION.SDK_INT >= 33) {
            if (ContextCompat.checkSelfPermission(appCtx, Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED) {
                return false;
            }
        }
        try {
            return NotificationManagerCompat.from(appCtx).areNotificationsEnabled();
        } catch (Exception ignored) {
            return true;
        }
    }

    public static boolean canUseFullScreenIntent(Context context) {
        if (context == null) return true;
        if (Build.VERSION.SDK_INT < 34) return true;
        try {
            Context appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;
            NotificationManager manager = (NotificationManager) appCtx.getSystemService(Context.NOTIFICATION_SERVICE);
            return manager == null || manager.canUseFullScreenIntent();
        } catch (Throwable ignored) {
            return true;
        }
    }

    public static void openFullScreenIntentSettings(Context context) {
        if (context == null) return;
        Context appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;
        if (Build.VERSION.SDK_INT >= 34) {
            try {
                Intent fsiIntent = new Intent(
                        "android.settings.MANAGE_APP_USE_FULL_SCREEN_INTENT",
                        Uri.parse("package:" + appCtx.getPackageName())
                );
                fsiIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                appCtx.startActivity(fsiIntent);
                return;
            } catch (Throwable ignored) {
            }
        }
        try {
            Intent notifIntent = new Intent();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                notifIntent.setAction("android.settings.APP_NOTIFICATION_SETTINGS");
                notifIntent.putExtra("android.provider.extra.APP_PACKAGE", appCtx.getPackageName());
            } else {
                notifIntent.setAction("android.settings.APPLICATION_DETAILS_SETTINGS");
                notifIntent.setData(Uri.parse("package:" + appCtx.getPackageName()));
            }
            notifIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            appCtx.startActivity(notifIntent);
        } catch (Throwable ignored) {
        }
    }

    /**
     * Opens OEM / Android Lockscreen Wake Notification settings ("Bangunkan layar saat notifikasi diterima")
     * with safe fallback to Display Settings or App Full-Screen Intent Settings.
     */
    public static void openLockscreenWakeSettings(Context context) {
        if (context == null) return;
        Context appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;
        try {
            Intent lockScreenSettings = new Intent("android.settings.LOCK_SCREEN_SETTINGS");
            lockScreenSettings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            appCtx.startActivity(lockScreenSettings);
            return;
        } catch (Throwable ignored) {
        }
        try {
            Intent notifSettings = new Intent("android.settings.NOTIFICATION_SETTINGS");
            notifSettings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            appCtx.startActivity(notifSettings);
            return;
        } catch (Throwable ignored) {
        }
        openFullScreenIntentSettings(appCtx);
    }

    private static int resolveNotificationSmallIcon(Context appCtx) {
        try {
            if (R.drawable.ic_stat_tibyan != 0) {
                return R.drawable.ic_stat_tibyan;
            }
        } catch (Throwable ignored) {
        }
        return android.R.drawable.ic_popup_reminder;
    }

    public static void showHeadsUpNotification(
            final Context context,
            final String notifId,
            final String title,
            final String body,
            final String targetUrl
    ) {
        showHeadsUpNotification(context, notifId, title, body, targetUrl, null, null, null);
    }

    public static void showHeadsUpNotification(
            final Context context,
            final String notifId,
            final String title,
            final String body,
            final String targetUrl,
            final String eventType,
            final String deduplicationKey,
            final String explicitSoundVariant
    ) {
        if (context == null) return;
        final Context appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;
        createNotificationChannels(appCtx);

        if (notifId != null && !notifId.startsWith("test-") && isNotificationSeen(appCtx, notifId)) {
            return;
        }

        // Capture pre-wake display interactivity & keyguard lock state BEFORE acquiring screen wake lock
        PowerManager pm = (PowerManager) appCtx.getSystemService(Context.POWER_SERVICE);
        boolean isInteractive = true;
        if (pm != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.KITKAT_WATCH) {
            isInteractive = pm.isInteractive();
        }

        KeyguardManager km = (KeyguardManager) appCtx.getSystemService(Context.KEYGUARD_SERVICE);
        boolean isKeyguardLocked = km != null && km.isKeyguardLocked();
        boolean needsWakeScreen = !isInteractive || isKeyguardLocked;

        try {
            final NotificationManager manager = (NotificationManager) appCtx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager == null) {
                return;
            }

            int rawHash = notifId != null
                    ? Math.abs(notifId.hashCode())
                    : (int) (System.currentTimeMillis() & 0x7fffffff);
            if (rawHash == Integer.MIN_VALUE) {
                rawHash = 100000;
            }
            int requestCode = (Math.abs(rawHash) % 900_000_000) + 10_000;
            int shadeCode = requestCode + 950_000_000;

            Intent intent = new Intent(appCtx, MainActivity.class);
            intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            if (targetUrl != null && !targetUrl.isEmpty()) {
                intent.putExtra("target_url", targetUrl);
            }
            if (notifId != null && !notifId.isEmpty()) {
                intent.putExtra("notif_id", notifId);
            }
            intent.putExtra("notif_req_code", requestCode);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                flags |= PendingIntent.FLAG_IMMUTABLE;
            }
            PendingIntent pendingIntent = PendingIntent.getActivity(appCtx, requestCode, intent, flags);

            String soundVariant = resolveNotificationSoundVariant(
                    notifId, title, body, eventType, deduplicationKey, explicitSoundVariant
            );
            String channelId = resolveNotificationChannelId(soundVariant);
            Uri customSoundUri = resolveCustomNotificationSoundUri(appCtx, soundVariant);
            int smallIcon = resolveNotificationSmallIcon(appCtx);
            String resolvedTitle = title != null && !title.isEmpty() ? title : "Tibyan Employee Hub";
            String resolvedBody = body != null && !body.isEmpty() ? body : "Anda memiliki notifikasi baru";
            boolean isPrayer = notifId != null && notifId.startsWith("prayer-");
            // When the screen is sleeping (!isInteractive), use CATEGORY_ALARM alongside setFullScreenIntent
            // so Android 15-16 / ColorOS grants screen-on elevation instead of silent lockscreen-only delivery.
            String category = (isPrayer || !isInteractive)
                    ? NotificationCompat.CATEGORY_ALARM
                    : NotificationCompat.CATEGORY_MESSAGE;

            Notification publicLockscreenCopy = isPrayer
                    ? null
                    : new NotificationCompat.Builder(appCtx, channelId)
                            .setSmallIcon(smallIcon)
                            .setContentTitle("Tibyan Employee Hub")
                            .setContentText("Anda memiliki notifikasi baru — buka kunci layar untuk melihat rincian.")
                            .setAutoCancel(true)
                            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                            .build();

            NotificationCompat.Builder builder = new NotificationCompat.Builder(appCtx, channelId)
                    .setSmallIcon(smallIcon)
                    .setContentTitle(resolvedTitle)
                    .setContentText(resolvedBody)
                    .setStyle(new NotificationCompat.BigTextStyle().bigText(body != null ? body : ""))
                    .setDefaults(NotificationCompat.DEFAULT_LIGHTS | NotificationCompat.DEFAULT_VIBRATE)
                    .setSound(customSoundUri)
                    .setVibrate(new long[]{0, 350, 120, 350, 120, 400})
                    .setVisibility(isPrayer ? NotificationCompat.VISIBILITY_PUBLIC : NotificationCompat.VISIBILITY_PRIVATE)
                    .setAutoCancel(true)
                    .setWhen(System.currentTimeMillis())
                    .setShowWhen(true)
                    .setContentIntent(pendingIntent);

            if (publicLockscreenCopy != null) {
                builder.setPublicVersion(publicLockscreenCopy);
            }

            boolean canFullScreen = Build.VERSION.SDK_INT < 34 || manager.canUseFullScreenIntent();
            if (needsWakeScreen) {
                // When screen is sleeping or locked:
                // Trigger Full-Screen Intent to TibyanWakeScreenActivity to light up the display cleanly on the lockscreen.
                if (canFullScreen) {
                    Intent wakeIntent = new Intent(appCtx, TibyanWakeScreenActivity.class);
                    wakeIntent.setData(Uri.parse("tibyan://wake/" + requestCode + "/" + System.currentTimeMillis()));
                    wakeIntent.setFlags(
                            Intent.FLAG_ACTIVITY_NEW_TASK
                            | Intent.FLAG_ACTIVITY_NO_USER_ACTION
                            | Intent.FLAG_ACTIVITY_SINGLE_TOP
                            | Intent.FLAG_ACTIVITY_CLEAR_TOP
                    );
                    int wakeFlags = PendingIntent.FLAG_CANCEL_CURRENT;
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                        wakeFlags |= PendingIntent.FLAG_IMMUTABLE;
                    }
                    PendingIntent wakePendingIntent;
                    if (Build.VERSION.SDK_INT >= 34) {
                        Bundle wakeOptions = ActivityOptions.makeBasic()
                                .setPendingIntentBackgroundActivityStartMode(
                                        ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED
                                )
                                .toBundle();
                        wakePendingIntent = PendingIntent.getActivity(
                                appCtx,
                                requestCode + 1,
                                wakeIntent,
                                wakeFlags,
                                wakeOptions
                        );
                    } else {
                        wakePendingIntent = PendingIntent.getActivity(
                                appCtx,
                                requestCode + 1,
                                wakeIntent,
                                wakeFlags
                        );
                    }
                    builder.setFullScreenIntent(wakePendingIntent, true);
                }
                builder.setPriority(NotificationCompat.PRIORITY_MAX)
                        .setCategory(category);
            } else {
                builder.setPriority(NotificationCompat.PRIORITY_HIGH)
                        .setCategory(category);
            }

            // Post notification synchronously on the caller thread so BroadcastReceivers complete IPC before finishing
            try {
                manager.cancel(shadeCode);
            } catch (Exception ignored) {
            }
            manager.notify(requestCode, builder.build());

            // Wake physical screen AFTER manager.notify() so NotificationManagerService evaluates FSI while !isInteractive
            if (needsWakeScreen) {
                acquireScreenWakeLock(appCtx, 10000L);
            }
            // Play custom ringtone directly when OS channel does not yet bind the expected custom raw resource
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O
                    || !channelUsesCustomSound(appCtx, manager, channelId, soundVariant)) {
                playDistinctiveNativeChime(appCtx, soundVariant);
            }
            if (notifId != null) {
                markNotificationSeen(appCtx, notifId);
            }

            // Schedule retract check so banner closes cleanly back into the shade after ringtone completes
            final int activeCode = requestCode;
            final int activeShadeCode = shadeCode;
            final String finalTitle = resolvedTitle;
            final String finalBody = resolvedBody;
            final int finalSmallIcon = smallIcon;
            final PendingIntent finalPendingIntent = pendingIntent;
            final long postedWhen = System.currentTimeMillis();
            final long initialRetractDelayMs = SOUND_VARIANT_ANNOUNCEMENT.equals(soundVariant)
                    ? 4500L
                    : soundVariant.startsWith("leave_stage_")
                        ? 3400L
                        : HEADS_UP_RETRACT_DELAY_MS;

            scheduleRetractAttempt(
                    appCtx,
                    manager,
                    activeCode,
                    activeShadeCode,
                    finalTitle,
                    finalBody,
                    finalPendingIntent,
                    finalSmallIcon,
                    postedWhen,
                    0,
                    initialRetractDelayMs
            );
        } catch (Exception ignored) {
        }
    }

    private static void scheduleRetractAttempt(
            final Context appCtx,
            final NotificationManager manager,
            final int requestCode,
            final int shadeCode,
            final String title,
            final String body,
            final PendingIntent pendingIntent,
            final int smallIcon,
            final long postedWhen,
            final int attempt
    ) {
        scheduleRetractAttempt(
                appCtx,
                manager,
                requestCode,
                shadeCode,
                title,
                body,
                pendingIntent,
                smallIcon,
                postedWhen,
                attempt,
                HEADS_UP_RETRACT_DELAY_MS
        );
    }

    private static void scheduleRetractAttempt(
            final Context appCtx,
            final NotificationManager manager,
            final int requestCode,
            final int shadeCode,
            final String title,
            final String body,
            final PendingIntent pendingIntent,
            final int smallIcon,
            final long postedWhen,
            final int attempt,
            final long delayMs
    ) {
        Runnable task = new Runnable() {
            @Override
            public void run() {
                try {
                    if (appCtx == null || manager == null) return;
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !isNotificationStillActive(manager, requestCode)) {
                        return;
                    }

                    PowerManager pm = (PowerManager) appCtx.getSystemService(Context.POWER_SERVICE);
                    boolean isInteractive = pm == null
                            || Build.VERSION.SDK_INT < Build.VERSION_CODES.KITKAT_WATCH
                            || pm.isInteractive();
                    KeyguardManager km = (KeyguardManager) appCtx.getSystemService(Context.KEYGUARD_SERVICE);
                    boolean isKeyguardLocked = km != null && km.isKeyguardLocked();

                    // Auto-demote to shade ONLY if the user is actively using the phone unlocked.
                    // While sleeping/locked, re-check briefly so unlock immediately collapses sticky HUD.
                    if (isInteractive && !isKeyguardLocked) {
                        demoteHeadsUpToShade(
                                appCtx,
                                manager,
                                requestCode,
                                shadeCode,
                                title,
                                body,
                                pendingIntent,
                                smallIcon,
                                postedWhen
                        );
                    } else if (attempt < RETRACT_MAX_LOCKED_ATTEMPTS) {
                        scheduleRetractAttempt(
                                appCtx,
                                manager,
                                requestCode,
                                shadeCode,
                                title,
                                body,
                                pendingIntent,
                                smallIcon,
                                postedWhen,
                                attempt + 1,
                                HEADS_UP_RETRACT_DELAY_MS
                        );
                    }
                } catch (Exception ignored) {
                }
            }
        };

        try {
            RETRACT_SCHEDULER.schedule(task, Math.max(HEADS_UP_RETRACT_DELAY_MS, delayMs), TimeUnit.MILLISECONDS);
        } catch (Exception e) {
            new Handler(Looper.getMainLooper()).postDelayed(task, Math.max(HEADS_UP_RETRACT_DELAY_MS, delayMs));
        }
    }

    private static boolean isNotificationStillActive(NotificationManager manager, int targetId) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
            return true;
        }
        try {
            android.service.notification.StatusBarNotification[] active = manager.getActiveNotifications();
            if (active != null) {
                for (android.service.notification.StatusBarNotification sbn : active) {
                    if (sbn.getId() == targetId) {
                        return true;
                    }
                }
            }
            return false;
        } catch (Exception ignored) {
            return true;
        }
    }

    /**
     * Silently demotes an active heads-up notification into the notification shade after 2.5 seconds:
     * posts a silent drawer copy on a distinct shadeCode on CHANNEL_ID_SHADE (IMPORTANCE_DEFAULT, silent),
     * then immediately cancels requestCode so SystemUI HeadsUpManager closes the floating pop-up banner
     * while keeping the card visible inside the notification drawer.
     */
    private static void demoteHeadsUpToShade(
            Context context,
            NotificationManager manager,
            int requestCode,
            int shadeCode,
            String title,
            String body,
            PendingIntent pendingIntent,
            int smallIcon,
            long postedWhen
    ) {
        if (context == null || manager == null) return;
        try {
            PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
            boolean isInteractive = pm == null
                    || Build.VERSION.SDK_INT < Build.VERSION_CODES.KITKAT_WATCH
                    || pm.isInteractive();
            KeyguardManager km = (KeyguardManager) context.getSystemService(Context.KEYGUARD_SERVICE);
            boolean isKeyguardLocked = km != null && km.isKeyguardLocked();

            // Guard: Never demote if the device is sleeping or keyguard is locked
            if (!(isInteractive && !isKeyguardLocked)) {
                return;
            }

            // If the user already clicked or swiped away the notification, do nothing
            if (!isNotificationStillActive(manager, requestCode)) {
                return;
            }

            // 1. Post silently on CHANNEL_ID_SHADE with distinct shadeCode first so drawer retains the card seamlessly
            Notification publicShadeCopy = new NotificationCompat.Builder(context, CHANNEL_ID_SHADE)
                    .setSmallIcon(smallIcon)
                    .setContentTitle("Tibyan Employee Hub")
                    .setContentText("Notifikasi baru tersedia — buka kunci layar untuk melihat rincian.")
                    .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                    .setSilent(true)
                    .build();

            NotificationCompat.Builder shadeBuilder = new NotificationCompat.Builder(context, CHANNEL_ID_SHADE)
                    .setSmallIcon(smallIcon)
                    .setContentTitle(title)
                    .setContentText(body)
                    .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                    .setPriority(NotificationCompat.PRIORITY_LOW)
                    .setCategory(NotificationCompat.CATEGORY_MESSAGE)
                    .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
                    .setPublicVersion(publicShadeCopy)
                    .setAutoCancel(true)
                    .setOnlyAlertOnce(true)
                    .setSilent(true)
                    .setDefaults(0)
                    .setSound(null)
                    .setVibrate(null)
                    .setWhen(postedWhen)
                    .setShowWhen(true)
                    .setContentIntent(pendingIntent);

            manager.notify(shadeCode, shadeBuilder.build());
            // 2. Immediately cancel urgent heads-up ID so SystemUI dismisses the floating pop-up banner now
            manager.cancel(requestCode);
        } catch (Exception ignored) {
        }
    }
}
