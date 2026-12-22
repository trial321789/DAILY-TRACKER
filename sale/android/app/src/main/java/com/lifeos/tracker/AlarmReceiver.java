package com.lifeos.tracker;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.app.NotificationCompat;

import java.util.Date;

/**
 * Fires at the alarm time: posts a full-screen alarm notification and
 * tries to open the ringing screen right away.
 */
public class AlarmReceiver extends BroadcastReceiver {

    public static final String EXTRA_TITLE = "alarmTitle";
    public static final String EXTRA_BODY = "alarmBody";
    public static final String EXTRA_AT = "alarmAt";
    public static final String EXTRA_ID = "alarmId";
    public static final String EXTRA_TYPE = "alarmType";
    public static final String CHANNEL_ID = "lifeos_alarm_v2";
    public static final int NOTIFICATION_ID = 9500;

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;

        String title = intent.getStringExtra(EXTRA_TITLE);
        if (title == null || title.isEmpty()) title = "Alarm";
        String body = intent.getStringExtra(EXTRA_BODY);
        long at = intent.getLongExtra(EXTRA_AT, 0L);
        int code = intent.getIntExtra(EXTRA_ID, NOTIFICATION_ID);
        String when = at > 0
                ? android.text.format.DateFormat.getTimeFormat(context).format(new Date(at))
                : "";

        Intent activityIntent = new Intent(context, AlarmActivity.class);
        activityIntent.putExtra(EXTRA_TITLE, title);
        activityIntent.putExtra(EXTRA_BODY, body);
        activityIntent.putExtra(EXTRA_AT, at);
        activityIntent.putExtra(EXTRA_ID, code);
        activityIntent.putExtra(EXTRA_TYPE, intent.getStringExtra(EXTRA_TYPE));
        activityIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);

        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent fullScreen =
                PendingIntent.getActivity(context, code, activityIntent, flags);

        NotificationManager manager =
                (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        createChannel(manager);

        // Android 14+ can withhold full-screen intents; offer the setting.
        boolean fullScreenAllowed = true;
        if (Build.VERSION.SDK_INT >= 34 && manager != null) {
            fullScreenAllowed = manager.canUseFullScreenIntent();
        }

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_lifeos)
                .setContentTitle(title)
                .setContentText(body == null || body.isEmpty() ? when : body)
                .setSubText(when)
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setFullScreenIntent(fullScreen, true)
                .setContentIntent(fullScreen)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setDefaults(NotificationCompat.DEFAULT_ALL)
                .setOngoing(true)
                .setAutoCancel(false);

        if (!fullScreenAllowed) {
            Intent allow = new Intent(
                    Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT,
                    Uri.parse("package:" + context.getPackageName()));
            allow.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            PendingIntent allowPending = PendingIntent.getActivity(context, 999, allow, flags);
            builder.addAction(0, "Allow on-screen alarms", allowPending);
        }

        // With "display over other apps" the activity opens even when the
        // phone is unlocked (Android otherwise downgrades it to a pop-up).
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(context)) {
            Intent overlay = new Intent(
                    Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:" + context.getPackageName()));
            overlay.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            PendingIntent overlayPending = PendingIntent.getActivity(context, 998, overlay, flags);
            builder.addAction(0, "Allow alarms over other apps", overlayPending);
        }

        if (manager != null) manager.notify(code, builder.build());

        // When the app is allowed to, skip the notification step entirely.
        try {
            context.startActivity(activityIntent);
        } catch (Exception ignored) {
            // Android may block background activity starts; the
            // full-screen notification covers that case.
        }
    }

    private void createChannel(NotificationManager manager) {
        if (manager == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        // The first alarm channel used the full alarm ringtone; drop it.
        if (manager.getNotificationChannel("lifeos_alarm") != null) {
            manager.deleteNotificationChannel("lifeos_alarm");
        }
        if (manager.getNotificationChannel(CHANNEL_ID) != null) return;

        NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID, "Alarm", NotificationManager.IMPORTANCE_HIGH);
        channel.setDescription("Ringing alarm for reminders, aims and special events");

        Uri sound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
        AudioAttributes audio = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build();
        channel.setSound(sound, audio);
        channel.enableVibration(true);
        channel.setVibrationPattern(new long[] { 0, 800, 500 });

        manager.createNotificationChannel(channel);
    }
}
