package com.lifeos.tracker;

import android.app.Activity;
import android.app.AlarmManager;
import android.app.AlertDialog;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.TimePickerDialog;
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

import java.util.Calendar;
import java.util.Date;

/**
 * The ringing alarm screen: shows over the lock screen, keeps the
 * screen on, loops the notification sound and vibrates until the user
 * dismisses it or asks to be reminded later.
 *
 * Water and break nudges arrive here too ("gentle"): one notification
 * tone, a static stick man, and no looping sound.
 */
public class AlarmActivity extends Activity {

    private static final int SNOOZE_OPTIONS[] = { 5, 10, 15, 30 };

    private MediaPlayer player;
    private Vibrator vibrator;
    private String title;
    private String body;
    private String type = "";
    private boolean gentle;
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
        type = getIntent().getStringExtra(AlarmReceiver.EXTRA_TYPE);
        if (type == null) type = "";
        // Water / break: one tone, no loop, a static stick man.
        gentle = type.equals("water") || type.equals("break");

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

        if (gentle) {
            StickManView man = new StickManView(this);
            man.setMode(type.equals("water") ? StickManView.MODE_DRINK : StickManView.MODE_REST);
            man.setContentDescription(type.equals("water") ? "Stick man drinking water" : "Stick man taking a break");
            LinearLayout.LayoutParams manParams = new LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    (int) (170 * density));
            manParams.topMargin = pad / 2;
            manParams.bottomMargin = pad / 2;
            card.addView(man, manParams);
        }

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

        // Row 1: Yes / No. Row 2: Dismiss. Row 3: "Remind me later"
        // as text. Row 4: 5 / 10 / 15 minutes + the clock picker.
        LinearLayout row1 = new LinearLayout(this);
        row1.setOrientation(LinearLayout.HORIZONTAL);

        Button yes = themedButton("Yes", true);
        Button no = themedButton("No", false);
        yes.setOnClickListener((view) -> { completeAction("yes"); finish(); });
        no.setOnClickListener((view) -> { completeAction("no"); finish(); });
        row1.addView(yes, halfParams(density, pad));
        row1.addView(no, halfParams(density, pad));
        layout.addView(row1);

        Button dismiss = themedButton("Dismiss", false);
        dismiss.setOnClickListener((view) -> finish());
        LinearLayout.LayoutParams dismissParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT);
        dismissParams.topMargin = pad / 2;
        layout.addView(dismiss, dismissParams);

        TextView laterLabel = new TextView(this);
        laterLabel.setText("Remind me later");
        laterLabel.setTextSize(14);
        laterLabel.setGravity(Gravity.CENTER);
        laterLabel.setTextColor(Color.parseColor("#94a3b8"));
        LinearLayout.LayoutParams labelParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT);
        labelParams.topMargin = pad;
        layout.addView(laterLabel, labelParams);

        LinearLayout row4 = new LinearLayout(this);
        row4.setOrientation(LinearLayout.HORIZONTAL);
        int[] options = { 5, 10, 15 };
        for (int minutes : options) {
            Button option = themedButton(minutes + " min", false);
            option.setOnClickListener((view) -> { snooze(minutes); finish(); });
            row4.addView(option, halfParams(density, pad));
        }
        Button pick = themedButton("Pick a time", false);
        pick.setOnClickListener((view) -> pickSnoozeTime());
        row4.addView(pick, halfParams(density, pad));
        layout.addView(row4);

        setContentView(layout);
        startRinging();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        recreate();
    }

    private void startRinging() {
        if (!gentle) {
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
        }

        vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
        if (vibrator != null && vibrator.hasVibrator()) {
            if (gentle) {
                // One short buzz: the notification channel plays the tone once.
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    vibrator.vibrate(VibrationEffect.createOneShot(400, VibrationEffect.DEFAULT_AMPLITUDE));
                } else {
                    vibrator.vibrate(400);
                }
            } else {
                long[] pattern = { 0, 600, 400 };
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    vibrator.vibrate(VibrationEffect.createWaveform(pattern, 0));
                } else {
                    vibrator.vibrate(pattern, 0);
                }
            }
        }
    }

    private LinearLayout.LayoutParams halfParams(float density, int pad) {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
                0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
        params.setMargins((int) (3 * density), pad / 2, (int) (3 * density), 0);
        return params;
    }

    /** A button in the app palette instead of the default Android look. */
    private Button themedButton(String label, boolean primary) {
        float density = getResources().getDisplayMetrics().density;
        Button button = new Button(this);
        button.setText(label);
        button.setTextSize(15);
        button.setAllCaps(false);
        button.setTextColor(Color.WHITE);

        GradientDrawable shape = new GradientDrawable();
        shape.setColor(Color.parseColor(primary ? "#3b82f6" : "#1e293b"));
        shape.setCornerRadius(14 * density);
        shape.setStroke((int) density, Color.parseColor(primary ? "#3b82f6" : "#475569"));
        button.setBackground(shape);
        return button;
    }

    /** Records Yes/No so the app can update the data on its next launch. */
    private void completeAction(String action) {
        String date = new java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US).format(new Date());
        getSharedPreferences("lifeos", MODE_PRIVATE)
                .edit()
                .putString("pendingAction", type + "|" + action + "|" + date)
                .apply();
    }

    private void pickSnooze() {
        CharSequence[] labels = new CharSequence[SNOOZE_OPTIONS.length + 1];
        for (int i = 0; i < SNOOZE_OPTIONS.length; i++) labels[i] = SNOOZE_OPTIONS[i] + " minutes";
        labels[SNOOZE_OPTIONS.length] = "Pick a time…";

        new AlertDialog.Builder(this)
                .setTitle("Remind me later")
                .setItems(labels, (dialog, which) -> {
                    if (which == SNOOZE_OPTIONS.length) {
                        pickSnoozeTime();
                    } else {
                        snooze(SNOOZE_OPTIONS[which]);
                        finish();
                    }
                })
                .setNegativeButton("Cancel", null)
                .show();
    }

    /** Choose the exact clock time to be reminded at. */
    private void pickSnoozeTime() {
        Calendar now = Calendar.getInstance();
        new TimePickerDialog(
                this,
                (view, hour, minute) -> {
                    Calendar target = Calendar.getInstance();
                    target.set(Calendar.HOUR_OF_DAY, hour);
                    target.set(Calendar.MINUTE, minute);
                    target.set(Calendar.SECOND, 0);
                    target.set(Calendar.MILLISECOND, 0);
                    if (target.getTimeInMillis() <= System.currentTimeMillis()) {
                        target.add(Calendar.DAY_OF_MONTH, 1);
                    }
                    snoozeAt(target.getTimeInMillis());
                    finish();
                },
                now.get(Calendar.HOUR_OF_DAY),
                now.get(Calendar.MINUTE),
                DateFormat.is24HourFormat(this)
        ).show();
    }

    private void snooze(int minutes) {
        snoozeAt(System.currentTimeMillis() + minutes * 60000L);
    }

    private void snoozeAt(long at) {
        Intent intent = new Intent(this, AlarmReceiver.class);
        intent.putExtra(AlarmReceiver.EXTRA_TITLE, title);
        intent.putExtra(AlarmReceiver.EXTRA_BODY, body);
        intent.putExtra(AlarmReceiver.EXTRA_AT, at);
        intent.putExtra(AlarmReceiver.EXTRA_ID, notificationId);
        intent.putExtra(AlarmReceiver.EXTRA_TYPE, type);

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
