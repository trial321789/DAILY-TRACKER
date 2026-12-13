package com.lifeos.tracker;

import android.app.Activity;
import android.app.AlarmManager;
import android.app.AlertDialog;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.text.format.DateFormat;
import android.view.Gravity;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextClock;
import android.widget.TextView;

import java.util.Date;

/**
 * The ringing alarm screen: shows over the lock screen, keeps the
 * screen on, loops the notification sound and vibrates until the user
 * dismisses it or asks to be reminded later.
 */
public class AlarmActivity extends Activity {

    private static final int SNOOZE_OPTIONS[] = { 5, 10, 15, 30 };

    private MediaPlayer player;
    private Vibrator vibrator;
    private String title;
    private String body;
    private long eventAt;
    private int notificationId;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(
                    WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED |
                    WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON |
                    WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD);
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        title = getIntent().getStringExtra(AlarmReceiver.EXTRA_TITLE);
        if (title == null || title.isEmpty()) title = "Alarm";
        body = getIntent().getStringExtra(AlarmReceiver.EXTRA_BODY);
        eventAt = getIntent().getLongExtra(AlarmReceiver.EXTRA_AT, 0L);
        notificationId = getIntent().getIntExtra(AlarmReceiver.EXTRA_ID, AlarmReceiver.NOTIFICATION_ID);

        float density = getResources().getDisplayMetrics().density;
        int pad = (int) (24 * density);

        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setGravity(Gravity.CENTER);
        layout.setBackgroundColor(Color.parseColor("#0f172a"));
        layout.setPadding(pad, pad, pad, pad);

        TextClock clock = new TextClock(this);
        clock.setFormat12Hour("hh:mm");
        clock.setFormat24Hour("HH:mm");
        clock.setTextSize(56);
        clock.setTextColor(Color.WHITE);
        layout.addView(clock);

        // Big container with the alarm title and the event time.
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setGravity(Gravity.CENTER);
        card.setPadding(pad, pad, pad, pad);

        GradientDrawable background = new GradientDrawable();
        background.setColor(Color.parseColor("#1e293b"));
        background.setCornerRadius(28 * density);
        background.setStroke((int) density, Color.parseColor("#334155"));
        card.setBackground(background);

        LinearLayout.LayoutParams cardParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT);
        cardParams.topMargin = pad;
        card.setLayoutParams(cardParams);

        TextView titleView = new TextView(this);
        titleView.setText(title);
        titleView.setTextSize(28);
        titleView.setGravity(Gravity.CENTER);
        titleView.setTextColor(Color.parseColor("#f1f5f9"));
        card.addView(titleView);

        TextView timeView = new TextView(this);
        String when = eventAt > 0
                ? DateFormat.getTimeFormat(this).format(new Date(eventAt))
                : DateFormat.getTimeFormat(this).format(new Date());
        timeView.setText("Event time · " + when);
        timeView.setTextSize(16);
        timeView.setGravity(Gravity.CENTER);
        timeView.setTextColor(Color.parseColor("#94a3b8"));
        card.addView(timeView);

        if (body != null && !body.isEmpty()) {
            TextView bodyView = new TextView(this);
            bodyView.setText(body);
            bodyView.setTextSize(15);
            bodyView.setGravity(Gravity.CENTER);
            bodyView.setTextColor(Color.parseColor("#94a3b8"));
            card.addView(bodyView);
        }

        layout.addView(card);

        Button later = new Button(this);
        later.setText("Remind me later");
        later.setTextSize(18);
        LinearLayout.LayoutParams laterParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT);
        laterParams.topMargin = pad;
        later.setLayoutParams(laterParams);
        later.setOnClickListener((view) -> pickSnooze());
        layout.addView(later);

        Button dismiss = new Button(this);
        dismiss.setText("Dismiss");
        dismiss.setTextSize(18);
        LinearLayout.LayoutParams dismissParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT);
        dismissParams.topMargin = pad / 2;
        dismiss.setLayoutParams(dismissParams);
        dismiss.setOnClickListener((view) -> finish());
        layout.addView(dismiss);

        setContentView(layout);
        startRinging();
    }

    private void startRinging() {
        try {
            Uri sound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
            if (sound != null) {
                player = new MediaPlayer();
                player.setAudioAttributes(new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build());
                player.setDataSource(this, sound);
                player.setLooping(true);
                player.prepare();
                player.start();
            }
        } catch (Exception ignored) {
            // No notification sound available: vibration still runs.
        }

        vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
        if (vibrator != null && vibrator.hasVibrator()) {
            long[] pattern = { 0, 600, 400 };
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                vibrator.vibrate(VibrationEffect.createWaveform(pattern, 0));
            } else {
                vibrator.vibrate(pattern, 0);
            }
        }
    }

    private void pickSnooze() {
        CharSequence[] labels = new CharSequence[SNOOZE_OPTIONS.length];
        for (int i = 0; i < SNOOZE_OPTIONS.length; i++) labels[i] = SNOOZE_OPTIONS[i] + " minutes";

        new AlertDialog.Builder(this)
                .setTitle("Remind me later")
                .setItems(labels, (dialog, which) -> {
                    snooze(SNOOZE_OPTIONS[which]);
                    finish();
                })
                .setNegativeButton("Cancel", null)
                .show();
    }

    private void snooze(int minutes) {
        long at = System.currentTimeMillis() + minutes * 60000L;

        Intent intent = new Intent(this, AlarmReceiver.class);
        intent.putExtra(AlarmReceiver.EXTRA_TITLE, title);
        intent.putExtra(AlarmReceiver.EXTRA_BODY, body);
        intent.putExtra(AlarmReceiver.EXTRA_AT, at);
        intent.putExtra(AlarmReceiver.EXTRA_ID, notificationId);

        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent pending = PendingIntent.getBroadcast(this, notificationId, intent, flags);

        AlarmManager alarms = (AlarmManager) getSystemService(Context.ALARM_SERVICE);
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
    }

    private void stopRinging() {
        if (player != null) {
            try { player.stop(); } catch (Exception ignored) { }
            player.release();
            player = null;
        }
        if (vibrator != null) vibrator.cancel();

        NotificationManager manager =
                (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager != null) manager.cancel(notificationId);
    }

    @Override
    protected void onDestroy() {
        stopRinging();
        super.onDestroy();
    }
}
