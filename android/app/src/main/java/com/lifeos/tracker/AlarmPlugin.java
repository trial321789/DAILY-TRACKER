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
 * notification). Reminders, aims and special events will use this;
 * the drawer's Test alarm exercises it today.
 */
@CapacitorPlugin(name = "Alarm")
public class AlarmPlugin extends Plugin {

    private static final int ALARM_REQUEST = 9500;

    @PluginMethod
    public void schedule(PluginCall call) {
        long at = call.getLong("at", 0L);
        if (at <= System.currentTimeMillis()) at = System.currentTimeMillis() + 1000;

        Intent intent = new Intent(getContext(), AlarmReceiver.class);
        intent.putExtra(AlarmReceiver.EXTRA_TITLE, call.getString("title", "Alarm"));
        intent.putExtra(AlarmReceiver.EXTRA_BODY, call.getString("body", ""));
        intent.putExtra(AlarmReceiver.EXTRA_AT, at);

        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent pending = PendingIntent.getBroadcast(getContext(), ALARM_REQUEST, intent, flags);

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
        Intent intent = new Intent(getContext(), AlarmReceiver.class);
        int flags = PendingIntent.FLAG_NO_CREATE;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent pending = PendingIntent.getBroadcast(getContext(), ALARM_REQUEST, intent, flags);
        if (pending != null) {
            AlarmManager alarms = (AlarmManager) getContext().getSystemService(Context.ALARM_SERVICE);
            alarms.cancel(pending);
            pending.cancel();
        }
        call.resolve();
    }
}
