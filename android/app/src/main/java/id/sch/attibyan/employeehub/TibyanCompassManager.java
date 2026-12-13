package id.sch.attibyan.employeehub;

import android.content.Context;
import android.hardware.GeomagneticField;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Build;
import android.os.SystemClock;
import android.view.Display;
import android.view.Surface;
import android.view.WindowManager;
import android.webkit.WebView;
import java.util.Locale;

/**
 * Hardware magnetometer/rotation-vector compass controller for Android APK.
 * Registers listeners strictly while the Qibla modal is open to avoid background drain.
 */
public class TibyanCompassManager implements SensorEventListener {
    private static final long MIN_DISPATCH_INTERVAL_MS = 45L;

    private final Context context;
    private final MainActivity activity;
    private final SensorManager sensorManager;

    private final Sensor rotationVectorSensor;
    private final Sensor geomagneticRotationSensor;
    private final Sensor accelerometerSensor;
    private final Sensor magnetometerSensor;

    private final float[] rotationMatrix = new float[9];
    private final float[] remappedMatrix = new float[9];
    private final float[] orientationAngles = new float[3];
    private final float[] accelReading = new float[3];
    private final float[] magnetReading = new float[3];

    private boolean hasAccel = false;
    private boolean hasMagnet = false;
    private boolean isDesiredActive = false;
    private boolean isRegistered = false;

    private double refLat = 3.5952;
    private double refLng = 98.6722;
    private double refElev = 27.0;
    private int currentAccuracy = SensorManager.SENSOR_STATUS_ACCURACY_MEDIUM;
    private long lastDispatchMs = 0L;

    public TibyanCompassManager(MainActivity activity) {
        this.activity = activity;
        this.context = activity.getApplicationContext();
        this.sensorManager = (SensorManager) context.getSystemService(Context.SENSOR_SERVICE);
        if (sensorManager != null) {
            this.rotationVectorSensor = sensorManager.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR);
            this.geomagneticRotationSensor = sensorManager.getDefaultSensor(Sensor.TYPE_GEOMAGNETIC_ROTATION_VECTOR);
            this.accelerometerSensor = sensorManager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
            this.magnetometerSensor = sensorManager.getDefaultSensor(Sensor.TYPE_MAGNETIC_FIELD);
        } else {
            this.rotationVectorSensor = null;
            this.geomagneticRotationSensor = null;
            this.accelerometerSensor = null;
            this.magnetometerSensor = null;
        }
    }

    public boolean hasCompassSensor() {
        return rotationVectorSensor != null
                || geomagneticRotationSensor != null
                || (accelerometerSensor != null && magnetometerSensor != null);
    }

    public synchronized void start(double lat, double lng, double elev) {
        this.refLat = lat;
        this.refLng = lng;
        this.refElev = elev;
        this.isDesiredActive = true;
        registerListeners();
    }

    public synchronized void stop() {
        this.isDesiredActive = false;
        unregisterListeners();
    }

    public synchronized void onHostPause() {
        unregisterListeners();
    }

    public synchronized void onHostResume() {
        if (isDesiredActive) {
            registerListeners();
        }
    }

    private void registerListeners() {
        if (sensorManager == null || isRegistered || !hasCompassSensor()) {
            return;
        }
        int rateUs = SensorManager.SENSOR_DELAY_UI;
        if (rotationVectorSensor != null) {
            isRegistered = sensorManager.registerListener(this, rotationVectorSensor, rateUs);
        } else if (geomagneticRotationSensor != null) {
            isRegistered = sensorManager.registerListener(this, geomagneticRotationSensor, rateUs);
        } else if (accelerometerSensor != null && magnetometerSensor != null) {
            hasAccel = false;
            hasMagnet = false;
            boolean okAccel = sensorManager.registerListener(this, accelerometerSensor, rateUs);
            boolean okMag = sensorManager.registerListener(this, magnetometerSensor, rateUs);
            isRegistered = okAccel && okMag;
        }
    }

    private void unregisterListeners() {
        if (sensorManager != null && isRegistered) {
            try {
                sensorManager.unregisterListener(this);
            } catch (Exception ignored) {
            }
            isRegistered = false;
        }
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {
        if (sensor != null && (sensor.getType() == Sensor.TYPE_MAGNETIC_FIELD
                || sensor.getType() == Sensor.TYPE_ROTATION_VECTOR
                || sensor.getType() == Sensor.TYPE_GEOMAGNETIC_ROTATION_VECTOR)) {
            this.currentAccuracy = accuracy;
        }
    }

    @Override
    public void onSensorChanged(SensorEvent event) {
        if (!isDesiredActive || event == null) return;

        boolean matrixReady = false;
        int type = event.sensor.getType();
        if (type == Sensor.TYPE_ROTATION_VECTOR || type == Sensor.TYPE_GEOMAGNETIC_ROTATION_VECTOR) {
            try {
                SensorManager.getRotationMatrixFromVector(rotationMatrix, event.values);
                matrixReady = true;
            } catch (Exception ignored) {
                matrixReady = false;
            }
        } else if (type == Sensor.TYPE_ACCELEROMETER) {
            System.arraycopy(event.values, 0, accelReading, 0, Math.min(3, event.values.length));
            hasAccel = true;
            if (hasMagnet) {
                matrixReady = SensorManager.getRotationMatrix(rotationMatrix, null, accelReading, magnetReading);
            }
        } else if (type == Sensor.TYPE_MAGNETIC_FIELD) {
            System.arraycopy(event.values, 0, magnetReading, 0, Math.min(3, event.values.length));
            hasMagnet = true;
            if (hasAccel) {
                matrixReady = SensorManager.getRotationMatrix(rotationMatrix, null, accelReading, magnetReading);
            }
        }

        if (!matrixReady) return;

        long nowMs = SystemClock.elapsedRealtime();
        if (nowMs - lastDispatchMs < MIN_DISPATCH_INTERVAL_MS) return;
        lastDispatchMs = nowMs;

        int screenRotation = getDisplayRotation();
        int axisX = SensorManager.AXIS_X;
        int axisY = SensorManager.AXIS_Y;
        switch (screenRotation) {
            case Surface.ROTATION_90:
                axisX = SensorManager.AXIS_Y;
                axisY = SensorManager.AXIS_MINUS_X;
                break;
            case Surface.ROTATION_180:
                axisX = SensorManager.AXIS_MINUS_X;
                axisY = SensorManager.AXIS_MINUS_Y;
                break;
            case Surface.ROTATION_270:
                axisX = SensorManager.AXIS_MINUS_Y;
                axisY = SensorManager.AXIS_X;
                break;
            default:
                break;
        }

        SensorManager.remapCoordinateSystem(rotationMatrix, axisX, axisY, remappedMatrix);
        SensorManager.getOrientation(remappedMatrix, orientationAngles);

        double magneticHeadingDeg = Math.toDegrees(orientationAngles[0]);
        float declination = 0f;
        try {
            GeomagneticField geoField = new GeomagneticField(
                    (float) refLat,
                    (float) refLng,
                    (float) refElev,
                    System.currentTimeMillis()
            );
            declination = geoField.getDeclination();
        } catch (Exception ignored) {
        }

        double trueHeadingDeg = ((magneticHeadingDeg + declination) % 360.0 + 360.0) % 360.0;
        double cosTilt = Math.min(1.0, Math.max(-1.0, Math.abs(rotationMatrix[8])));
        double tiltDeg = Math.toDegrees(Math.acos(cosTilt));
        boolean needsCalibration = currentAccuracy <= SensorManager.SENSOR_STATUS_ACCURACY_LOW;

        dispatchToWebView(trueHeadingDeg, tiltDeg, needsCalibration);
    }

    @SuppressWarnings("deprecation")
    private int getDisplayRotation() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                Display display = activity.getDisplay();
                if (display != null) return display.getRotation();
            }
            WindowManager wm = (WindowManager) context.getSystemService(Context.WINDOW_SERVICE);
            if (wm != null && wm.getDefaultDisplay() != null) {
                return wm.getDefaultDisplay().getRotation();
            }
        } catch (Exception ignored) {
        }
        return Surface.ROTATION_0;
    }

    private void dispatchToWebView(final double heading, final double tiltDeg, final boolean needsCalibration) {
        if (activity == null || activity.getBridge() == null) return;
        final WebView webView = activity.getBridge().getWebView();
        if (webView == null) return;

        final String script = String.format(
                Locale.US,
                "window.dispatchEvent(new CustomEvent('tibyan:native-compass',{detail:{heading:%.2f,tiltDeg:%.1f,needsCalibration:%s,accuracyLevel:%d,hasSensor:true}}));",
                heading,
                tiltDeg,
                needsCalibration ? "true" : "false",
                currentAccuracy
        );

        webView.post(new Runnable() {
            @Override
            public void run() {
                webView.evaluateJavascript(script, null);
            }
        });
    }
}
