package com.lifeos.tracker;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Schedules real alarms (full-screen ringing screen, not just a
 * notification). Each `id` keeps its own alarm, so reminders, aims and
 * special events can all be scheduled at once.
 */
@CapacitorPlugin(name = "Alarm")
public class AlarmPlugin extends Plugin {

    // Above every local-notification id (those stay below 10000).
    private static final int ALARM_BASE = 10000;

    /**
     * Stable per-reminder request / notification code. The full 31-bit
     * range is used: a small modulus made different alarms collide and
     * silently replace each other once there were many of them.
     */
    static int codeFor(String id) {
        return ALARM_BASE + Math.floorMod(String.valueOf(id).hashCode(), 1_000_000_000);
    }

    @PluginMethod
    public void schedule(PluginCall call) {
        long at = call.getLong("at", 0L);
        if (at <= System.currentTimeMillis()) at = System.currentTimeMillis() + 1000;

        int code = codeFor(call.getString("id", "alarm"));

        Intent intent = new Intent(getContext(), AlarmReceiver.class);
        intent.putExtra(AlarmReceiver.EXTRA_ID, code);
        intent.putExtra(AlarmReceiver.EXTRA_TITLE, call.getString("title", "Alarm"));
        intent.putExtra(AlarmReceiver.EXTRA_BODY, call.getString("body", ""));
        intent.putExtra(AlarmReceiver.EXTRA_AT, at);
        intent.putExtra(AlarmReceiver.EXTRA_TYPE, call.getString("type", ""));

        PendingIntent pending = pendingIntent(intent, code, PendingIntent.FLAG_UPDATE_CURRENT);
        AlarmManager alarms = (AlarmManager) getContext().getSystemService(Context.ALARM_SERVICE);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !alarms.canScheduleExactAlarms()) {
                alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending);
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending);
            } else {
                alarms.setExact(AlarmManager.RTC_WAKEUP, at, pending);
            }
        } catch (SecurityException denied) {
            alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending);
        }

        JSObject result = new JSObject();
        result.put("at", at);
        call.resolve(result);
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        int code = codeFor(call.getString("id", "alarm"));
        Intent intent = new Intent(getContext(), AlarmReceiver.class);

        int flags = PendingIntent.FLAG_NO_CREATE;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent pending = PendingIntent.getBroadcast(getContext(), code, intent, flags);
        if (pending != null) {
            AlarmManager alarms = (AlarmManager) getContext().getSystemService(Context.ALARM_SERVICE);
            alarms.cancel(pending);
            pending.cancel();
        }
        call.resolve();
    }

    /** Which permissions the alarm features need, and whether they are on. */
    @PluginMethod
    public void permissionStatus(PluginCall call) {
        Context context = getContext();
        JSObject result = new JSObject();

        boolean notifications = true;
        try {
            notifications = androidx.core.app.NotificationManagerCompat.from(context)
                    .areNotificationsEnabled();
        } catch (Exception ignored) { }
        result.put("notifications", notifications);

        boolean exact = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            AlarmManager alarms = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            exact = alarms.canScheduleExactAlarms();
        }
        result.put("exactAlarm", exact);

        boolean fullScreen = true;
        if (Build.VERSION.SDK_INT >= 34) {
            android.app.NotificationManager manager =
                    (android.app.NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            fullScreen = manager.canUseFullScreenIntent();
        }
        result.put("fullScreen", fullScreen);

        boolean overlay = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            overlay = android.provider.Settings.canDrawOverlays(context);
        }
        result.put("overlay", overlay);

        call.resolve(result);
    }

    /** Opens the system page where one permission is granted. */
    @PluginMethod
    public void openPermission(PluginCall call) {
        Context context = getContext();
        String which = call.getString("which", "");
        Intent intent = null;

        if ("notifications".equals(which)) {
            intent = new Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, context.getPackageName());
        } else if ("exactAlarm".equals(which) && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            intent = new Intent(android.provider.Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                    android.net.Uri.parse("package:" + context.getPackageName()));
        } else if ("fullScreen".equals(which) && Build.VERSION.SDK_INT >= 34) {
            intent = new Intent(android.provider.Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT,
                    android.net.Uri.parse("package:" + context.getPackageName()));
        } else if ("overlay".equals(which)) {
            intent = new Intent(android.provider.Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    android.net.Uri.parse("package:" + context.getPackageName()));
        }

        if (intent == null) {
            call.reject("Unknown permission: " + which);
            return;
        }
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        context.startActivity(intent);
        call.resolve();
    }

    /** Yes/No tapped on the full-screen alarm, applied by the app. */
    @PluginMethod
    public void takePendingAction(PluginCall call) {
        android.content.SharedPreferences prefs =
                getContext().getSharedPreferences("lifeos", Context.MODE_PRIVATE);
        String action = prefs.getString("pendingAction", "");
        prefs.edit().remove("pendingAction").apply();
        JSObject result = new JSObject();
        result.put("action", action);
        call.resolve(result);
    }

    private PendingIntent pendingIntent(Intent intent, int code, int behavior) {
        int flags = behavior;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.getBroadcast(getContext(), code, intent, flags);
    }
}
