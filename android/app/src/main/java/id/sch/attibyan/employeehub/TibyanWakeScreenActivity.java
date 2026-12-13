package id.sch.attibyan.employeehub;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;

/**
 * Ultra-lightweight translucent activity designed to reliably wake up the screen
 * when a high-priority push notification arrives while the device is sleeping or locked.
 *
 * Binds a minimal 1x1 transparent surface with keepScreenOn and holds wake flags
 * across OEM display panel wakeup latency (1400ms after resume, 2400ms safety cap),
 * then cleanly finishes without flickering.
 */
public class TibyanWakeScreenActivity extends Activity {

    private static final long WAKE_HOLD_AFTER_RESUME_MS = 1400L;
    private static final long WAKE_SAFETY_CAP_MS = 2400L;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final Runnable finishRunnable = new Runnable() {
        @Override
        public void run() {
            finishQuietly();
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        applyWakeFlagsAndLock();

        try {
            // Attach a real 1x1 transparent surface so SurfaceFlinger & OEM WindowManager
            // (ColorOS 15 / Android 16) keep the screen wake transaction alive through panel wakeup.
            View wakeSurface = new View(this);
            wakeSurface.setBackgroundColor(Color.TRANSPARENT);
            wakeSurface.setKeepScreenOn(true);
            setContentView(wakeSurface, new ViewGroup.LayoutParams(1, 1));
        } catch (Exception ignored) {
        }

        mainHandler.removeCallbacks(finishRunnable);
        mainHandler.postDelayed(finishRunnable, WAKE_SAFETY_CAP_MS);
    }

    @Override
    protected void onResume() {
        super.onResume();
        applyWakeFlagsAndLock();
        mainHandler.removeCallbacks(finishRunnable);
        mainHandler.postDelayed(finishRunnable, WAKE_HOLD_AFTER_RESUME_MS);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        applyWakeFlagsAndLock();
        mainHandler.removeCallbacks(finishRunnable);
        mainHandler.postDelayed(finishRunnable, WAKE_HOLD_AFTER_RESUME_MS);
    }

    @Override
    protected void onDestroy() {
        mainHandler.removeCallbacks(finishRunnable);
        super.onDestroy();
    }

    private void applyWakeFlagsAndLock() {
        try {
            Window window = getWindow();
            if (window != null) {
                window.setBackgroundDrawableResource(android.R.color.transparent);
                window.addFlags(
                        WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                        | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
                        | WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
                        | WindowManager.LayoutParams.FLAG_ALLOW_LOCK_WHILE_SCREEN_ON
                );
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
                setShowWhenLocked(true);
                setTurnScreenOn(true);
            }

            // Re-acquire fresh WakeLock pulse (NOT_HELD -> HELD transition wakes display)
            TibyanNotificationHelper.acquireScreenWakeLock(this, 10000L);
        } catch (Exception ignored) {
        }
    }

    @SuppressWarnings("deprecation")
    private void finishQuietly() {
        try {
            if (!isFinishing() && !isDestroyed()) {
                if (Build.VERSION.SDK_INT >= 34) {
                    overrideActivityTransition(Activity.OVERRIDE_TRANSITION_CLOSE, 0, 0);
                }
                finish();
                if (Build.VERSION.SDK_INT < 34) {
                    overridePendingTransition(0, 0);
                }
            }
        } catch (Exception ignored) {
        }
    }
}
