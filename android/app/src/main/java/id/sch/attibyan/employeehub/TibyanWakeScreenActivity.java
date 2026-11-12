package id.sch.attibyan.employeehub;

import android.app.Activity;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Window;
import android.view.WindowManager;

/**
 * Ultra-lightweight translucent activity designed to reliably wake up the screen
 * when a high-priority push notification arrives while the device is sleeping or locked.
 *
 * It turns on the display and shows the lockscreen with the notification card visible,
 * then cleanly finishes after 350ms without flickering.
 */
public class TibyanWakeScreenActivity extends Activity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        try {
            Window window = getWindow();
            if (window != null) {
                // Ensure translucent background
                window.setBackgroundDrawableResource(android.R.color.transparent);

                // Set window flags for wide OEM compatibility (ColorOS, RealmeUI, MIUI, OneUI, EMUI)
                window.addFlags(
                        WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                        | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
                        | WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
                        | WindowManager.LayoutParams.FLAG_ALLOW_LOCK_WHILE_SCREEN_ON
                );
            }

            // Modern Android 8.1+ (API 27+) APIs
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
                setShowWhenLocked(true);
                setTurnScreenOn(true);
            }

            // Foreground Activity wake lock (guaranteed to be honored by OEM WindowManager)
            TibyanNotificationHelper.acquireScreenWakeLock(this, 10000L);
        } catch (Exception ignored) {
        }

        // Clean, flicker-free finish after screen wake trigger (350ms)
        new Handler(Looper.getMainLooper()).postDelayed(new Runnable() {
            @Override
            public void run() {
                try {
                    if (!isFinishing()) {
                        finish();
                        overridePendingTransition(0, 0);
                    }
                } catch (Exception ignored) {
                }
            }
        }, 350L);
    }
}
