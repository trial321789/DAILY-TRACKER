package com.lifeos.tracker;

import android.Manifest;
import android.content.Context;
import android.content.SharedPreferences;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Build;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * Phone step counter (TYPE_STEP_COUNTER).
 *
 * The hardware value is cumulative since boot and keeps counting in the
 * sensor hub while the app is closed. The baseline (last read value) is
 * persisted, so tapping Auto reports every step since the previous tap —
 * including steps walked with the app closed. On reboot the counter
 * restarts from zero; then the steps since reboot are reported.
 *
 *   available() -> { available }
 *   start()     -> begins a one-shot read (asks for activity permission)
 *   read()      -> { steps } since the last read (waits for a sensor event)
 *   reset()     -> no-op kept for compatibility (read already advances)
 */
@CapacitorPlugin(
    name = "Steps",
    permissions = @Permission(
        alias = "activity",
        strings = { Manifest.permission.ACTIVITY_RECOGNITION }
    )
)
public class StepsPlugin extends Plugin implements SensorEventListener {

    private static final String PREFS = "lifeos_steps";
    private static final String KEY_VALUE = "cumValue";
    private static final String KEY_DATE = "cumDate";

    private SensorManager sensors;
    private Sensor counter;
    private PluginCall startCall;
    private PluginCall pendingRead;
    private boolean listening;
    private float captured = -1;

    @PluginMethod
    public void available(PluginCall call) {
        JSObject result = new JSObject();
        result.put("available", counter() != null);
        call.resolve(result);
    }

    @PluginMethod
    public void start(PluginCall call) {
        Sensor sensor = counter();
        if (sensor == null) {
            call.reject("This device has no step counter");
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                && getPermissionState("activity") != PermissionState.GRANTED) {
            startCall = call;
            requestPermissionForAlias("activity", call, "activityCallback");
            return;
        }

        begin(call);
    }

    @PermissionCallback
    private void activityCallback(PluginCall call) {
        if (getPermissionState("activity") == PermissionState.GRANTED) begin(call);
        else call.reject("Activity permission denied");
    }

    private void begin(PluginCall call) {
        listen();
        call.resolve();
    }

    @PluginMethod
    public void read(PluginCall call) {
        if (counter() == null) {
            call.reject("This device has no step counter");
            return;
        }
        if (captured >= 0) {
            resolveRead(call, captured);
            return;
        }
        listen();
        pendingRead = call;
    }

    @PluginMethod
    public void reset(PluginCall call) {
        // The baseline already advanced when read() resolved.
        call.resolve();
    }

    @Override
    public void onSensorChanged(SensorEvent event) {
        captured = event.values[0];
        if (pendingRead != null) {
            PluginCall call = pendingRead;
            pendingRead = null;
            resolveRead(call, captured);
        }
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) { }

    private void listen() {
        if (listening) return;
        captured = -1;
        sensors().registerListener(this, counter(), SensorManager.SENSOR_DELAY_NORMAL);
        listening = true;
    }

    private void stopListening() {
        if (!listening) return;
        sensors().unregisterListener(this);
        listening = false;
        captured = -1;
    }

    /** Steps since the last read; persists `latest` as the new baseline. */
    private void resolveRead(PluginCall call, float latest) {
        SharedPreferences prefs = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        float baseline = prefs.getFloat(KEY_VALUE, -1f);

        long steps;
        if (baseline < 0) {
            steps = 0; // first read ever: establish the baseline
        } else if (latest < baseline) {
            steps = Math.round(latest); // device rebooted: count since reboot
        } else {
            steps = Math.round(latest - baseline);
        }

        prefs.edit()
                .putFloat(KEY_VALUE, latest)
                .putString(KEY_DATE, new java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US)
                        .format(new java.util.Date()))
                .apply();

        stopListening();
        JSObject result = new JSObject();
        result.put("steps", steps);
        call.resolve(result);
    }

    @Override
    protected void handleOnDestroy() {
        stopListening();
        if (sensors != null) sensors.unregisterListener(this);
        super.handleOnDestroy();
    }

    private SensorManager sensors() {
        if (sensors == null) {
            sensors = (SensorManager) getContext().getSystemService(Context.SENSOR_SERVICE);
        }
        return sensors;
    }

    private Sensor counter() {
        if (counter == null) {
            SensorManager manager = sensors();
            counter = manager == null ? null : manager.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
        }
        return counter;
    }
}
