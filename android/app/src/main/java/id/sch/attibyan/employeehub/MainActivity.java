package id.sch.attibyan.employeehub;

import android.Manifest;
import android.app.KeyguardManager;
import android.content.Context;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.View;
import android.view.Window;
import android.webkit.ValueCallback;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import java.util.Locale;
import java.util.regex.Pattern;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private static final int REQ_POST_NOTIFICATIONS = 1001;
    private static final int REQ_DEVICE_CREDENTIAL = 1002;
    private static final Pattern SAFE_RELATIVE_ROUTE_PATTERN =
            Pattern.compile("^/[A-Za-z0-9\\-._~/%?=&+#]*$");
    private int statusBarHeightDp = 0;
    private int navigationBarHeightDp = 0;
    private int imeHeightDp = 0;
    private boolean imeVisible = false;
    private int lastDispatchedSafeTop = Integer.MIN_VALUE;
    private int lastDispatchedSafeBottom = Integer.MIN_VALUE;
    private int lastDispatchedImeDp = Integer.MIN_VALUE;
    private boolean lastDispatchedImeVisible = false;
    private boolean hasDispatchedInsetsOnce = false;
    private TibyanCompassManager compassManager;
    private OnBackPressedCallback backPressedCallback;
    private volatile boolean jsHasOpenOverlay = false;
    private boolean isEvaluatingBackNavigation = false;
    private long lastOverlayClosedAtMs = 0L;
    private boolean jsBridgeRegistered = false;

    @Override
    protected void load() {
        if (this.compassManager == null) {
            this.compassManager = new TibyanCompassManager(this);
        }
        WebView webView = findViewById(com.getcapacitor.android.R.id.webview);
        if (webView != null) {
            configureWebViewBridge(webView);
        }
        super.load();
        dispatchInsetsToWebView();
    }

    private void configureWebViewBridge(WebView webView) {
        if (webView == null) return;
        WebSettings settings = webView.getSettings();
        String ua = settings.getUserAgentString();
        if (ua == null || !ua.contains("TibyanAndroidAPK")) {
            settings.setUserAgentString((ua != null ? ua : "") + " TibyanAndroidAPK/1.12");
        }
        if (!jsBridgeRegistered) {
            webView.addJavascriptInterface(new TibyanJsBridge(this), "TibyanNativeAndroid");
            jsBridgeRegistered = true;
        }
    }

    public void requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= 33) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED) {
                ActivityCompat.requestPermissions(
                        this,
                        new String[]{Manifest.permission.POST_NOTIFICATIONS},
                        REQ_POST_NOTIFICATIONS
                );
            }
        }
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (this.compassManager == null) {
            this.compassManager = new TibyanCompassManager(this);
        }

        // 0. Configure Edge-to-Edge with Transparent Status Bar and Light Icons
        Window window = getWindow();
        WindowCompat.setDecorFitsSystemWindows(window, false);
        window.setStatusBarColor(Color.TRANSPARENT);
        setStatusBarTheme(false); // Default to light theme -> dark status bar icons

        // Listen for WindowInsets (Status Bar + Display Cutouts + Navigation Bars + Soft Keyboard IME)
        ViewCompat.setOnApplyWindowInsetsListener(window.getDecorView(), (v, windowInsets) -> {
            androidx.core.graphics.Insets insets = windowInsets.getInsets(
                    WindowInsetsCompat.Type.statusBars() | WindowInsetsCompat.Type.displayCutout()
            );
            androidx.core.graphics.Insets navInsets = windowInsets.getInsets(
                    WindowInsetsCompat.Type.navigationBars()
            );
            androidx.core.graphics.Insets imeInsets = windowInsets.getInsets(
                    WindowInsetsCompat.Type.ime()
            );
            boolean nextImeVisible = windowInsets.isVisible(WindowInsetsCompat.Type.ime())
                    && imeInsets.bottom > navInsets.bottom;
            int imeBottomPx = nextImeVisible ? Math.max(0, imeInsets.bottom) : 0;

            View contentRoot = findViewById(android.R.id.content);
            if (contentRoot != null && contentRoot.getPaddingBottom() != imeBottomPx) {
                contentRoot.setPadding(0, 0, 0, imeBottomPx);
            }

            float density = getResources().getDisplayMetrics().density;
            if (density > 0) {
                statusBarHeightDp = Math.round(insets.top / density);
                navigationBarHeightDp = Math.round(navInsets.bottom / density);
                imeHeightDp = nextImeVisible
                        ? Math.max(0, Math.round((imeInsets.bottom - navInsets.bottom) / density))
                        : 0;
            } else {
                imeHeightDp = 0;
            }
            imeVisible = nextImeVisible;

            if (!hasDispatchedInsetsOnce
                    || statusBarHeightDp != lastDispatchedSafeTop
                    || navigationBarHeightDp != lastDispatchedSafeBottom
                    || imeHeightDp != lastDispatchedImeDp
                    || imeVisible != lastDispatchedImeVisible) {
                dispatchInsetsToWebView();
            }
            return windowInsets;
        });

        // 1. Initialize High-Importance Notification Channels immediately
        TibyanNotificationHelper.createNotificationChannels(this);

        // Mark Activity visibly active BEFORE any permission dialog can trigger onPause()
        TibyanPushService.setActivityVisible(true);

        // 2. Request POST_NOTIFICATIONS runtime permission on Android 13+ (API 33+) after a short settle
        // so initial React hydration & remoteMessaging FGS startup never race an immediate onPause().
        if (Build.VERSION.SDK_INT >= 33
                && ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                        != PackageManager.PERMISSION_GRANTED) {
            new Handler(Looper.getMainLooper()).postDelayed(new Runnable() {
                @Override
                public void run() {
                    if (!isFinishing() && !isDestroyed()) {
                        requestNotificationPermissionIfNeeded();
                    }
                }
            }, 1200L);
        }

        // 3. Ensure Native JS Bridge & UA on Capacitor WebView (fallback if load() ran before attachment)
        if (getBridge() != null && getBridge().getWebView() != null) {
            configureWebViewBridge(getBridge().getWebView());
            dispatchInsetsToWebView();
        }

        // 4. Start Persistent Background Push Service
        TibyanPushService.setActivityResumed(true);
        startPushBackgroundService();

        // 5. Handle deep-link navigation if launched from a notification banner
        handleNotificationIntent(getIntent());

        // 6. Intercept Android hardware & gesture Back navigation so active modals/overlays close in-app
        registerBackNavigationHandler();

        // 7. Purge stale exported HR PDFs from app cache directory asynchronously (> 1 hour old)
        final Context appCtx = getApplicationContext();
        TibyanPushService.runInBackground(new Runnable() {
            @Override
            public void run() {
                TibyanJsBridge.purgeExportedDocumentCache(appCtx, 60L * 60L * 1000L);
            }
        });
    }

    public int getStatusBarHeightDp() {
        return statusBarHeightDp;
    }

    public int getNavigationBarHeightDp() {
        return navigationBarHeightDp;
    }

    public TibyanCompassManager getCompassManager() {
        return compassManager;
    }

    public void setJsHasOpenOverlay(boolean hasOpen) {
        this.jsHasOpenOverlay = hasOpen;
    }

    private static String normalizeBackOutcome(String rawResult) {
        if (rawResult == null) {
            return "root";
        }
        String cleaned = rawResult.trim();
        if (cleaned.startsWith("\"") && cleaned.endsWith("\"") && cleaned.length() >= 2) {
            cleaned = cleaned.substring(1, cleaned.length() - 1);
        }
        return cleaned.isEmpty() || "null".equals(cleaned) || "undefined".equals(cleaned)
                ? "root"
                : cleaned;
    }

    private void allowSystemRootBackExit() {
        if (backPressedCallback != null) {
            backPressedCallback.setEnabled(false);
        }
        try {
            getOnBackPressedDispatcher().onBackPressed();
        } catch (Exception ignored) {
            finish();
        }
    }

    private void registerBackNavigationHandler() {
        backPressedCallback = new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (isEvaluatingBackNavigation) {
                    return;
                }

                final WebView wv = getBridge() != null ? getBridge().getWebView() : null;
                if (wv == null || isFinishing() || isDestroyed()) {
                    allowSystemRootBackExit();
                    return;
                }

                isEvaluatingBackNavigation = true;
                wv.evaluateJavascript(
                        "(function(){ return window.__tibyanHandleNativeBack ? window.__tibyanHandleNativeBack() : 'root'; })()",
                        new ValueCallback<String>() {
                            @Override
                            public void onReceiveValue(String rawResult) {
                                isEvaluatingBackNavigation = false;
                                if (isFinishing() || isDestroyed()) {
                                    return;
                                }

                                String outcome = normalizeBackOutcome(rawResult);
                                if ("overlay".equals(outcome) || "dom-dialog".equals(outcome)) {
                                    lastOverlayClosedAtMs = SystemClock.uptimeMillis();
                                    return;
                                }
                                if ("history".equals(outcome)) {
                                    return;
                                }
                                if (wv.canGoBack()) {
                                    wv.goBack();
                                    return;
                                }
                                // Prevent accidental exit from gesture bounce right after closing Qibla/overlay modal
                                if (SystemClock.uptimeMillis() - lastOverlayClosedAtMs < 400L || jsHasOpenOverlay) {
                                    return;
                                }
                                allowSystemRootBackExit();
                            }
                        }
                );
            }
        };
        getOnBackPressedDispatcher().addCallback(this, backPressedCallback);
    }

    public void setStatusBarTheme(final boolean isDark) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                Window win = getWindow();
                if (win == null) return;
                WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(win, win.getDecorView());
                if (controller != null) {
                    // isAppearanceLightStatusBars(true) -> dark status icons (for light theme)
                    // isAppearanceLightStatusBars(false) -> light status icons (for dark theme)
                    controller.setAppearanceLightStatusBars(!isDark);
                }
            }
        });
    }

    private void dispatchInsetsToWebView() {
        if (getBridge() != null && getBridge().getWebView() != null) {
            final WebView wv = getBridge().getWebView();
            final int safeTop = statusBarHeightDp;
            final int safeBottom = navigationBarHeightDp;
            final int keyboardDp = imeHeightDp;
            final boolean keyboardOpen = imeVisible;
            lastDispatchedSafeTop = safeTop;
            lastDispatchedSafeBottom = safeBottom;
            lastDispatchedImeDp = keyboardDp;
            lastDispatchedImeVisible = keyboardOpen;
            hasDispatchedInsetsOnce = true;
            wv.post(new Runnable() {
                @Override
                public void run() {
                    String script = String.format(
                            Locale.US,
                            "document.documentElement.style.setProperty('--android-safe-top', '%dpx');" +
                            "document.documentElement.style.setProperty('--android-safe-bottom', '%dpx');" +
                            "document.documentElement.style.setProperty('--android-keyboard-height', '%dpx');" +
                            "document.documentElement.style.setProperty('--android-keyboard-open', '%s');" +
                            "window.dispatchEvent(new CustomEvent('tibyan:native-keyboard', {detail:{isOpen:%s,heightDp:%d,resizedByNative:true}}));",
                            safeTop,
                            safeBottom,
                            keyboardDp,
                            keyboardOpen ? "1" : "0",
                            keyboardOpen ? "true" : "false",
                            keyboardDp
                    );
                    wv.evaluateJavascript(script, null);
                }
            });
        }
    }

    @Override
    public void onStart() {
        super.onStart();
        TibyanPushService.setActivityVisible(true);
    }

    @Override
    public void onPause() {
        TibyanPushService.setActivityResumed(false);
        super.onPause();
        if (compassManager != null) {
            compassManager.onHostPause();
        }
        // Only arm JobScheduler & Doze alarms when leaving foreground (never churn startForegroundService in onPause/onStop)
        armBackgroundWatchdogsIfLoggedIn();
    }

    @Override
    public void onResume() {
        super.onResume();
        TibyanPushService.setActivityVisible(true);
        TibyanPushService.setActivityResumed(true);
        if (backPressedCallback != null) {
            backPressedCallback.setEnabled(true);
        }
        isEvaluatingBackNavigation = false;
        if (compassManager != null) {
            compassManager.onHostResume();
        }
        final Context appCtx = getApplicationContext();
        // Promote real-time remoteMessaging Foreground Service SYNCHRONOUSLY while Activity is visibly in PROCESS_STATE_TOP
        // (zero main-thread disk I/O via O(1) RAM cache check, immune to Android 14-16 ForegroundServiceStartNotAllowedException).
        if (TibyanNotificationHelper.hasUserContextFast(appCtx)) {
            TibyanPushService.start(appCtx);
            TibyanRealtimeWakeClient.verifyLivenessOrReconnect(appCtx);
        }
        armBackgroundServiceIfLoggedIn();
        TibyanPushService.runInBackground(new Runnable() {
            @Override
            public void run() {
                TibyanNotificationHelper.reloadSeenIdsFromDisk(appCtx);
                if (TibyanPrayerScheduler.isSessionActive(appCtx)) {
                    TibyanPrayerScheduler.checkDuePrayersAndNotify(appCtx);
                    TibyanPrayerScheduler.scheduleNextPrayerAlarm(appCtx);
                }
            }
        });
    }

    @Override
    public void onStop() {
        TibyanPushService.setActivityVisible(false);
        TibyanPushService.setActivityResumed(false);
        super.onStop();
        if (compassManager != null) {
            compassManager.onHostPause();
        }
        // Activity is now in background / Recent Apps: pre-arm JobScheduler + Doze alarms cleanly
        // so even an abrupt OEM SIGKILL swipe-away leaves background recovery armed.
        final Context appCtx = getApplicationContext();
        if (TibyanNotificationHelper.hasUserContextFast(appCtx)) {
            TibyanPushService.runInBackground(new Runnable() {
                @Override
                public void run() {
                    TibyanKeepAliveJobService.schedule(appCtx);
                    TibyanPushService.scheduleRestartAlarm(appCtx, 60_000L);
                }
            });
        }
        armBackgroundWatchdogsIfLoggedIn();
    }

    @Override
    public void onDestroy() {
        if (compassManager != null) {
            compassManager.stop();
        }
        super.onDestroy();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleNotificationIntent(intent);
    }

    private void armBackgroundServiceIfLoggedIn() {
        final Context appCtx = getApplicationContext();
        TibyanPushService.runInBackground(new Runnable() {
            @Override
            public void run() {
                if (TibyanPrayerScheduler.isSessionActive(appCtx)) {
                    TibyanPrayerScheduler.scheduleNextPrayerAlarm(appCtx);
                }
                String ctx = TibyanNotificationHelper.readUserContext(appCtx);
                if (ctx != null && !ctx.isEmpty()) {
                    TibyanPushService.start(appCtx);
                    TibyanRealtimeWakeClient.ensureConnected(appCtx);
                    TibyanKeepAliveJobService.schedule(appCtx);
                    TibyanPushService.scheduleRestartAlarm(appCtx, 180_000L);
                    TibyanPrayerScheduler.scheduleNextPrayerAlarm(appCtx);
                }
            }
        });
    }

    private void armBackgroundWatchdogsIfLoggedIn() {
        final Context appCtx = getApplicationContext();
        TibyanPushService.runInBackground(new Runnable() {
            @Override
            public void run() {
                if (TibyanPrayerScheduler.isSessionActive(appCtx)) {
                    TibyanPrayerScheduler.scheduleNextPrayerAlarm(appCtx);
                }
                String ctx = TibyanNotificationHelper.readUserContext(appCtx);
                if (ctx != null && !ctx.isEmpty()) {
                    TibyanRealtimeWakeClient.ensureConnected(appCtx);
                    boolean fgsUp = TibyanPushService.isForegroundRunning();
                    TibyanKeepAliveJobService.ensureFastScheduled(
                            appCtx,
                            fgsUp ? 300_000L : 45_000L
                    );
                    TibyanPushService.scheduleRestartAlarm(appCtx, fgsUp ? 180_000L : 60_000L);
                }
            }
        });
    }

    private void startPushBackgroundService() {
        armBackgroundServiceIfLoggedIn();
    }

    private void handleNotificationIntent(Intent intent) {
        if (intent == null) return;
        final String notifId = intent.getStringExtra("notif_id");
        final int notifReqCode = intent.getIntExtra("notif_req_code", 0);
        if ((notifId != null && !notifId.isEmpty()) || notifReqCode > 0) {
            intent.removeExtra("notif_id");
            intent.removeExtra("notif_req_code");
            final Context appCtx = getApplicationContext();
            TibyanPushService.runInBackground(new Runnable() {
                @Override
                public void run() {
                    if (notifId != null && !notifId.isEmpty()) {
                        TibyanNotificationHelper.markNotificationSeen(appCtx, notifId);
                    }
                    if (notifReqCode > 0) {
                        try {
                            android.app.NotificationManager nm = (android.app.NotificationManager)
                                    appCtx.getSystemService(Context.NOTIFICATION_SERVICE);
                            if (nm != null) {
                                nm.cancel(notifReqCode);
                                nm.cancel(notifReqCode + 950_000_000);
                            }
                        } catch (Throwable ignored) {
                        }
                    }
                }
            });
        }
        final String targetUrl = intent.getStringExtra("target_url");
        if (targetUrl != null && !targetUrl.isEmpty() && getBridge() != null && getBridge().getWebView() != null) {
            intent.removeExtra("target_url");
            final String trimmed = targetUrl.trim();
            final String safePath = (trimmed.startsWith("/")
                    && !trimmed.startsWith("//")
                    && SAFE_RELATIVE_ROUTE_PATTERN.matcher(trimmed).matches())
                    ? trimmed
                    : "/";
            final String quotedPath = JSONObject.quote(safePath);
            final WebView webView = getBridge().getWebView();
            webView.postDelayed(new Runnable() {
                @Override
                public void run() {
                    webView.evaluateJavascript(
                            "(function(p){if(window.location.pathname!==p){window.location.href=p;}})(" + quotedPath + ");",
                            null
                    );
                }
            }, 600);
        }
    }

    public boolean canAuthenticateBiometric() {
        KeyguardManager km = (KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
        if (km != null && km.isDeviceSecure()) {
            return true;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            BiometricManager bm = getSystemService(BiometricManager.class);
            if (bm != null) {
                int res = bm.canAuthenticate(
                        BiometricManager.Authenticators.BIOMETRIC_WEAK
                                | BiometricManager.Authenticators.DEVICE_CREDENTIAL
                );
                return res == BiometricManager.BIOMETRIC_SUCCESS;
            }
        }
        return false;
    }

    public void triggerBiometricAuthentication(String title, String subtitle) {
        final String safeTitle = (title != null && !title.isEmpty()) ? title : "Verifikasi Keamanan";
        final String safeSubtitle = (subtitle != null && !subtitle.isEmpty())
                ? subtitle
                : "Konfirmasi identitas Anda";

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            try {
                BiometricPrompt.Builder builder = new BiometricPrompt.Builder(this)
                        .setTitle(safeTitle)
                        .setSubtitle(safeSubtitle);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    builder.setAllowedAuthenticators(
                            BiometricManager.Authenticators.BIOMETRIC_WEAK
                                    | BiometricManager.Authenticators.DEVICE_CREDENTIAL
                    );
                } else {
                    builder.setDeviceCredentialAllowed(true);
                }
                BiometricPrompt prompt = builder.build();
                prompt.authenticate(
                        new CancellationSignal(),
                        getMainExecutor(),
                        new BiometricPrompt.AuthenticationCallback() {
                            @Override
                            public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                                dispatchBiometricResult(true, "authenticated");
                            }

                            @Override
                            public void onAuthenticationError(int errorCode, CharSequence errString) {
                                dispatchBiometricResult(false, errString != null ? errString.toString() : "cancelled");
                            }

                            @Override
                            public void onAuthenticationFailed() {
                                // Prompt stays open for retry
                            }
                        }
                );
                return;
            } catch (Exception ignored) {
                // Fall back to Keyguard confirm screen lock below
            }
        } else if (Build.VERSION.SDK_INT == Build.VERSION_CODES.P) {
            try {
                BiometricPrompt prompt = new BiometricPrompt.Builder(this)
                        .setTitle(safeTitle)
                        .setSubtitle(safeSubtitle)
                        .setNegativeButton("Batal", getMainExecutor(), new DialogInterface.OnClickListener() {
                            @Override
                            public void onClick(DialogInterface dialog, int which) {
                                dispatchBiometricResult(false, "cancelled");
                            }
                        })
                        .build();
                prompt.authenticate(
                        new CancellationSignal(),
                        getMainExecutor(),
                        new BiometricPrompt.AuthenticationCallback() {
                            @Override
                            public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                                dispatchBiometricResult(true, "authenticated");
                            }

                            @Override
                            public void onAuthenticationError(int errorCode, CharSequence errString) {
                                dispatchBiometricResult(false, errString != null ? errString.toString() : "cancelled");
                            }
                        }
                );
                return;
            } catch (Exception ignored) {
                // Fall back to Keyguard below
            }
        }

        launchDeviceCredentialFallback(safeTitle, safeSubtitle);
    }

    @SuppressWarnings("deprecation")
    private void launchDeviceCredentialFallback(String title, String subtitle) {
        KeyguardManager km = (KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
        if (km != null && km.isDeviceSecure()) {
            Intent intent = km.createConfirmDeviceCredentialIntent(title, subtitle);
            if (intent != null) {
                startActivityForResult(intent, REQ_DEVICE_CREDENTIAL);
                return;
            }
        }
        dispatchBiometricResult(false, "no_device_lock");
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_POST_NOTIFICATIONS) {
            TibyanPushService.setActivityVisible(true);
            armBackgroundServiceIfLoggedIn();
            final boolean granted = TibyanNotificationHelper.areNotificationsEnabled(this);
            if (getBridge() != null && getBridge().getWebView() != null) {
                final WebView wv = getBridge().getWebView();
                wv.post(new Runnable() {
                    @Override
                    public void run() {
                        String statusLiteral = granted ? "'granted'" : "'denied'";
                        wv.evaluateJavascript(
                                "window.dispatchEvent(new CustomEvent('tibyan:push-permission-changed',{detail:{status:"
                                        + statusLiteral
                                        + "}}));",
                                null
                        );
                    }
                });
            }
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_DEVICE_CREDENTIAL) {
            dispatchBiometricResult(resultCode == RESULT_OK, resultCode == RESULT_OK ? "authenticated" : "cancelled");
        }
    }

    private void dispatchBiometricResult(final boolean authenticated, final String reason) {
        if (getBridge() != null && getBridge().getWebView() != null) {
            final WebView wv = getBridge().getWebView();
            final String quotedReason = JSONObject.quote(reason != null ? reason : "");
            wv.post(new Runnable() {
                @Override
                public void run() {
                    String js = "window.dispatchEvent(new CustomEvent('tibyan:biometric-result',{detail:{authenticated:"
                            + (authenticated ? "true" : "false")
                            + ",reason:"
                            + quotedReason
                            + "}}));";
                    wv.evaluateJavascript(js, null);
                }
            });
        }
    }
}
