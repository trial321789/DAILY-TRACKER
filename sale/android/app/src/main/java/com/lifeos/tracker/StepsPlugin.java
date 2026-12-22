package com.lifeos.tracker;

import android.Manifest;
import android.content.Context;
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
 * Reads the phone's step counter while the app is open.
 *
 *   available() -> { available }
 *   start()     -> begins counting (asks for activity permission)
 *   read()      -> { steps } since the last reset
 *   reset()     -> makes "now" the new zero
 */
@CapacitorPlugin(
    name = "Steps",
    permissions = @Permission(
        alias = "activity",
        strings = { Manifest.permission.ACTIVITY_RECOGNITION }
    )
)
public class StepsPlugin extends Plugin implements SensorEventListener {

    private SensorManager sensors;
    private Sensor counter;
    private float baseline = -1;
    private float latest = -1;
    private PluginCall startCall;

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
        SensorManager manager = sensors();
        manager.registerListener(this, counter(), SensorManager.SENSOR_DELAY_NORMAL);
        call.resolve();
    }

    @PluginMethod
    public void read(PluginCall call) {
        JSObject result = new JSObject();
        result.put("steps", baseline >= 0 && latest >= 0 ? Math.max(0, Math.round(latest - baseline)) : 0);
        call.resolve(result);
    }

    @PluginMethod
    public void reset(PluginCall call) {
        if (latest >= 0) baseline = latest;
        call.resolve();
    }

    @Override
    public void onSensorChanged(SensorEvent event) {
        latest = event.values[0];
        if (baseline < 0) baseline = latest;
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) { }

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

    @Override
    protected void handleOnDestroy() {
        if (sensors != null) sensors.unregisterListener(this);
        super.handleOnDestroy();
    }
}
