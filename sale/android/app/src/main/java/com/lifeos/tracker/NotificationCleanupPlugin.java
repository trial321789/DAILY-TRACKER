package com.lifeos.tracker;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import com.getcapacitor.JSArray;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

/**
 * Auto-dismiss support: when a notification is shown, an alarm is armed
 * for 15 minutes later. The alarm cancels the notification if the user
 * has not answered it, even when the app is closed.
 *
 * Alarms are one-shot and keyed by (notification id, time), so a later
 * sync never invalidates an alarm that is already pending for a shown
 * notification. A stale alarm that fires late only cancels a
 * notification with the same id, which is harmless.
 */
@CapacitorPlugin(name = "NotificationCleanup")
public class NotificationCleanupPlugin extends Plugin {

    @PluginMethod
    public void schedule(PluginCall call) {
        JSArray items = call.getArray("items");
        if (items == null) {
            call.resolve();
            return;
        }

        AlarmManager alarms = (AlarmManager) getContext().getSystemService(Context.ALARM_SERVICE);
        long now = System.currentTimeMillis();

        for (int i = 0; i < items.length(); i++) {
            try {
                JSONObject item = items.getJSONObject(i);
                int id = item.getInt("id");
                long at = item.getLong("at");
                if (at <= now) continue;

                PendingIntent pending = cleanupIntent(id, at);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    // Inexact on purpose: cleanup needs no exact-alarm
                    // permission and a few minutes of delay is harmless.
                    alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending);
                } else {
                    alarms.set(AlarmManager.RTC_WAKEUP, at, pending);
                }
            } catch (Exception ignored) {
            }
        }

        call.resolve();
    }

    private PendingIntent cleanupIntent(int id, long at) {
        Intent intent = new Intent(getContext(), NotificationCleanupReceiver.class);
        intent.putExtra(NotificationCleanupReceiver.EXTRA_ID, id);

        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        // Unique per (id, time) so a newer alarm never replaces an older one.
        int requestCode = Long.hashCode(id * 1_000_003L + at);
        return PendingIntent.getBroadcast(getContext(), requestCode, intent, flags);
    }
}
