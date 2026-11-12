package id.sch.attibyan.employeehub;

import android.Manifest;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.Window;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final int REQ_POST_NOTIFICATIONS = 1001;
    private int statusBarHeightDp = 0;
    private int navigationBarHeightDp = 0;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // 0. Configure Edge-to-Edge with Transparent Status Bar and Light Icons
        Window window = getWindow();
        WindowCompat.setDecorFitsSystemWindows(window, false);
        window.setStatusBarColor(Color.TRANSPARENT);
        setStatusBarTheme(false); // Default to light theme -> dark status bar icons

        // Listen for WindowInsets (Status Bar + Display Cutouts such as Dynamic Island or Punch Hole)
        ViewCompat.setOnApplyWindowInsetsListener(window.getDecorView(), (v, windowInsets) -> {
            androidx.core.graphics.Insets insets = windowInsets.getInsets(
                    WindowInsetsCompat.Type.statusBars() | WindowInsetsCompat.Type.displayCutout()
            );
            androidx.core.graphics.Insets navInsets = windowInsets.getInsets(
                    WindowInsetsCompat.Type.navigationBars()
            );
            float density = getResources().getDisplayMetrics().density;
            if (density > 0) {
                statusBarHeightDp = Math.round(insets.top / density);
                navigationBarHeightDp = Math.round(navInsets.bottom / density);
            }

            dispatchInsetsToWebView();
            return windowInsets;
        });

        // 1. Initialize High-Importance Notification Channels immediately
        TibyanNotificationHelper.createNotificationChannels(this);

        // 2. Request POST_NOTIFICATIONS runtime permission on Android 13+ (API 33+)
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

        // 3. Register Native JS Bridge on Capacitor WebView
        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();
            WebSettings settings = webView.getSettings();
            String ua = settings.getUserAgentString();
            if (ua == null || !ua.contains("TibyanAndroidAPK")) {
                settings.setUserAgentString((ua != null ? ua : "") + " TibyanAndroidAPK/1.6");
            }
            webView.addJavascriptInterface(new TibyanJsBridge(this), "TibyanNativeAndroid");
            dispatchInsetsToWebView();
        }

        // 4. Start Persistent Background Push Service
        startPushBackgroundService();

        // 5. Handle deep-link navigation if launched from a notification banner
        handleNotificationIntent(getIntent());
    }

    public int getStatusBarHeightDp() {
        return statusBarHeightDp;
    }

    public int getNavigationBarHeightDp() {
        return navigationBarHeightDp;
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
            wv.post(new Runnable() {
                @Override
                public void run() {
                    String script = String.format(
                            "document.documentElement.style.setProperty('--android-safe-top', '%dpx');" +
                            "document.documentElement.style.setProperty('--android-safe-bottom', '%dpx');",
                            statusBarHeightDp, navigationBarHeightDp
                    );
                    wv.evaluateJavascript(script, null);
                }
            });
        }
    }

    @Override
    public void onPause() {
        super.onPause();
        // Re-arm background service + alarms right as the user backgrounds or swipes away the app
        armBackgroundServiceIfLoggedIn();
    }

    @Override
    public void onStop() {
        super.onStop();
        armBackgroundServiceIfLoggedIn();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleNotificationIntent(intent);
    }

    private void armBackgroundServiceIfLoggedIn() {
        String ctx = TibyanNotificationHelper.readUserContext(this);
        if (ctx != null && !ctx.isEmpty()) {
            TibyanNotificationHelper.purgeServiceNotification(this);
            TibyanNotificationHelper.writeUserContext(this, ctx);
            TibyanKeepAliveJobService.schedule(this);
            TibyanPushService.scheduleRestartAlarm(this, 4000L);
            TibyanPushService.start(this, ctx);
        }
    }

    private void startPushBackgroundService() {
        armBackgroundServiceIfLoggedIn();
    }

    private void handleNotificationIntent(Intent intent) {
        if (intent == null) return;
        final String targetUrl = intent.getStringExtra("target_url");
        if (targetUrl != null && !targetUrl.isEmpty() && getBridge() != null && getBridge().getWebView() != null) {
            intent.removeExtra("target_url");
            final WebView webView = getBridge().getWebView();
            webView.postDelayed(new Runnable() {
                @Override
                public void run() {
                    String safePath = targetUrl.replace("'", "");
                    webView.evaluateJavascript(
                            "if (window.location.pathname !== '" + safePath + "') { window.location.href = '" + safePath + "'; }",
                            null
                    );
                }
            }, 600);
        }
    }
}
