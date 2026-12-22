package com.lifeos.tracker;

import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Cancels a notification that was not answered within 15 minutes.
 * Runs from an alarm, so it works while the app is closed.
 */
public class NotificationCleanupReceiver extends BroadcastReceiver {

    public static final String EXTRA_ID = "notificationId";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;

        int id = intent.getIntExtra(EXTRA_ID, Integer.MIN_VALUE);
        if (id == Integer.MIN_VALUE) return;

        NotificationManager manager =
                (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager != null) manager.cancel(id);
    }
}
