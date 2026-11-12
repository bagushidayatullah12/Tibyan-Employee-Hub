package id.sch.attibyan.employeehub;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

public class TibyanPushService extends Service {
    public static final String ACTION_RESTART = "id.sch.attibyan.employeehub.ACTION_RESTART_PUSH_SERVICE";
    public static final String EXTRA_USER_CONTEXT = "extra_user_context_json";
    public static final int FOREGROUND_SERVICE_ID = 9901;
    private static final long ALARM_INTERVAL_MS = 6 * 1000L;
    private static final long HANDLER_POLL_MS = 4 * 1000L;

    private static volatile Network currentActiveNetwork = null;
    private static volatile PowerManager.WakeLock sWakeLock = null;
    private static volatile ConnectivityManager.NetworkCallback sNetworkCallback = null;
    private static volatile ScheduledExecutorService sScheduler = null;
    private static volatile Handler sMainHandler = null;
    private static volatile boolean sTickerRunning = false;
    private static volatile Context sAppContext = null;

    private static final Runnable STATIC_TICKER = new Runnable() {
        @Override
        public void run() {
            Context appCtx = sAppContext;
            if (appCtx != null) {
                try {
                    ensureStaticLocksHeld(appCtx);
                    spawnPollThread(appCtx);
                    scheduleRestartAlarm(appCtx, ALARM_INTERVAL_MS);
                    TibyanKeepAliveJobService.scheduleFast(appCtx, 3000L);
                } catch (Throwable ignored) {
                }
            }
            if (sMainHandler != null && sTickerRunning) {
                sMainHandler.postDelayed(this, HANDLER_POLL_MS);
            }
        }
    };

    public static Network getActiveNetwork() {
        return currentActiveNetwork;
    }

    public static void start(Context context) {
        start(context, null);
    }

    /**
     * Starts the service and/or ensures daemon running without any foreground banner.
     */
    public static void start(Context context, String jsonContext) {
        if (context == null) return;
        Context appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;
        sAppContext = appCtx;
        if (jsonContext != null && !jsonContext.isEmpty()) {
            TibyanNotificationHelper.writeUserContext(appCtx, jsonContext);
        }
        ensureDaemonRunning(appCtx);
        try {
            Intent intent = new Intent(appCtx, TibyanPushService.class);
            if (jsonContext != null && !jsonContext.isEmpty()) {
                intent.putExtra(EXTRA_USER_CONTEXT, jsonContext);
            }
            appCtx.startService(intent);
        } catch (Throwable ignored) {
        }
    }

    /**
     * Initializes and keeps the in-process daemon alive without any status bar notification.
     */
    public static synchronized void ensureDaemonRunning(Context context) {
        if (context == null) return;
        Context appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;
        sAppContext = appCtx;
        TibyanNotificationHelper.purgeServiceNotification(appCtx);
        ensureStaticLocksHeld(appCtx);
        registerStaticNetworkCallback(appCtx);
        startStaticPollingLoop(appCtx);
    }

    public static synchronized void stopDaemon(Context context) {
        sTickerRunning = false;
        if (sMainHandler != null) {
            sMainHandler.removeCallbacks(STATIC_TICKER);
        }
        if (sScheduler != null) {
            sScheduler.shutdownNow();
            sScheduler = null;
        }
        unregisterStaticNetworkCallback(context);
        TibyanNotificationHelper.purgeServiceNotification(context);
    }

    /** Schedules an exact wakeup broadcast to TibyanBootReceiver so polling continues in Doze/swipe-away. */
    public static void scheduleRestartAlarm(Context context, long delayMs) {
        try {
            AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;
            Intent intent = new Intent(context, TibyanBootReceiver.class).setAction(ACTION_RESTART);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
            PendingIntent pi = PendingIntent.getBroadcast(context, 7701, intent, flags);
            long triggerAt = System.currentTimeMillis() + Math.max(3000L, delayMs);
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi);
        } catch (Throwable ignored) {
        }
    }

    /** Retained for compatibility - ensures NO notification is displayed. */
    public static void updateSyncStatus(Context context, String lastSyncTime, boolean success) {
        TibyanNotificationHelper.purgeServiceNotification(context);
    }

    private static synchronized void ensureStaticLocksHeld(Context context) {
        try {
            if (sWakeLock == null) {
                PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    sWakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "tibyan:push_poll_lock");
                    sWakeLock.setReferenceCounted(false);
                }
            }
            if (sWakeLock != null) {
                sWakeLock.acquire(8000L);
            }
        } catch (Throwable ignored) {
        }
    }

    private static synchronized void registerStaticNetworkCallback(Context context) {
        try {
            ConnectivityManager cm = (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return;

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                Network active = cm.getActiveNetwork();
                if (active != null) {
                    currentActiveNetwork = active;
                }
            }

            if (sNetworkCallback == null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                sNetworkCallback = new ConnectivityManager.NetworkCallback() {
                    @Override
                    public void onAvailable(Network network) {
                        currentActiveNetwork = network;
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

    private static synchronized void unregisterStaticNetworkCallback(Context context) {
        try {
            if (sNetworkCallback != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                ConnectivityManager cm = (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
                if (cm != null) {
                    cm.unregisterNetworkCallback(sNetworkCallback);
                }
                sNetworkCallback = null;
            }
        } catch (Throwable ignored) {
        }
    }

    private static synchronized void startStaticPollingLoop(final Context appCtx) {
        if (sMainHandler == null) {
            sMainHandler = new Handler(Looper.getMainLooper());
        }
        if (!sTickerRunning) {
            sTickerRunning = true;
            sMainHandler.removeCallbacks(STATIC_TICKER);
            sMainHandler.postDelayed(STATIC_TICKER, 1000L);
        }

        if (sScheduler == null || sScheduler.isShutdown()) {
            sScheduler = Executors.newScheduledThreadPool(2);
            sScheduler.scheduleWithFixedDelay(new Runnable() {
                @Override
                public void run() {
                    try {
                        ensureStaticLocksHeld(appCtx);
                        TibyanNotificationPoller.pollOnce(appCtx);
                        scheduleRestartAlarm(appCtx, ALARM_INTERVAL_MS);
                        TibyanKeepAliveJobService.scheduleFast(appCtx, 3000L);
                    } catch (Throwable ignored) {
                    }
                }
            }, 2, 5, TimeUnit.SECONDS);
        }
    }

    public static void spawnPollThread(final Context appCtx) {
        Thread t = new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    TibyanNotificationPoller.pollOnce(appCtx);
                } catch (Throwable ignored) {
                }
            }
        }, "tibyan-poll-worker");
        t.setDaemon(true);
        t.start();
    }

    @Override
    public void onCreate() {
        super.onCreate();
        sAppContext = getApplicationContext();
        ensureDaemonRunning(this);
        TibyanKeepAliveJobService.schedule(this);
        scheduleRestartAlarm(this, ALARM_INTERVAL_MS);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        sAppContext = getApplicationContext();
        if (intent != null) {
            String extraCtx = intent.getStringExtra(EXTRA_USER_CONTEXT);
            if (extraCtx != null && !extraCtx.isEmpty()) {
                TibyanNotificationHelper.writeUserContext(getApplicationContext(), extraCtx);
            }
        }
        ensureDaemonRunning(this);
        spawnPollThread(getApplicationContext());
        TibyanKeepAliveJobService.schedule(this);
        scheduleRestartAlarm(this, ALARM_INTERVAL_MS);
        return START_STICKY;
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        Context appCtx = getApplicationContext();
        sAppContext = appCtx;
        ensureDaemonRunning(appCtx);
        spawnPollThread(appCtx);
        TibyanKeepAliveJobService.scheduleFast(appCtx, 2000L);
        scheduleRestartAlarm(appCtx, 2000L);
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        Context appCtx = getApplicationContext();
        if (TibyanNotificationHelper.readUserContext(appCtx) != null) {
            TibyanKeepAliveJobService.scheduleFast(appCtx, 2000L);
            scheduleRestartAlarm(appCtx, 2000L);
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
