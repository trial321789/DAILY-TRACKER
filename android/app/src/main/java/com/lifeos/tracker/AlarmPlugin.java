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

    private PendingIntent pendingIntent(Intent intent, int code, int behavior) {
        int flags = behavior;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.getBroadcast(getContext(), code, intent, flags);
    }
}
