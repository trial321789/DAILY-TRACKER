package com.lifeos.tracker;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.widget.RemoteViews;

/**
 * Home-screen "Quick notes" widget: category chips pick one of the five
 * note types and a scrollable list shows every note saved today for it.
 * Widgets cannot host a text field, so the mic and the add row open the
 * quick note dialog.
 */
public class NotesWidgetProvider extends AppWidgetProvider {

    static final String[] CATEGORIES = { "positive", "improve", "common", "learned", "office" };
    static final String REMINDERS = "reminders";
    static final String ACTION_SELECT = "com.lifeos.tracker.widget.SELECT_CATEGORY";
    static final String EXTRA_CATEGORY = "category";

    private static final int[] CHIPS = {
        R.id.chip_positive, R.id.chip_improve, R.id.chip_common,
        R.id.chip_learned, R.id.chip_office
    };

    private static final String PREFS = "lifeos_notes_widget";
    private static final String KEY_CATEGORY = "category";

    static String selected(Context context) {
        String value = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .getString(KEY_CATEGORY, "positive");
        if (REMINDERS.equals(value)) return REMINDERS;
        for (String category : CATEGORIES) {
            if (category.equals(value)) return category;
        }
        return "positive";
    }

    private static void select(Context context, String category) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit().putString(KEY_CATEGORY, category).apply();
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (intent != null && ACTION_SELECT.equals(intent.getAction())) {
            String category = intent.getStringExtra(EXTRA_CATEGORY);
            if (category != null) {
                select(context, category);
                updateAll(context);
            }
        }
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] appWidgetIds) {
        for (int id : appWidgetIds) manager.updateAppWidget(id, buildViews(context));
        manager.notifyAppWidgetViewDataChanged(appWidgetIds, android.R.id.list);
    }

    /** Refresh every placed widget (after notes or the category change). */
    public static void updateAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        ComponentName widget = new ComponentName(context, NotesWidgetProvider.class);
        int[] ids = manager.getAppWidgetIds(widget);
        for (int id : ids) manager.updateAppWidget(id, buildViews(context));
        if (ids.length > 0) manager.notifyAppWidgetViewDataChanged(ids, android.R.id.list);
    }

    static RemoteViews buildViews(Context context) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.notes_widget);

        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }

        String selected = selected(context);

        Intent open = new Intent(context, MainActivity.class);
        views.setOnClickPendingIntent(
                R.id.widget_title, PendingIntent.getActivity(context, 1, open, flags));

        // The bell switches the list to upcoming reminders.
        Intent bell = new Intent(context, NotesWidgetProvider.class);
        bell.setAction(ACTION_SELECT);
        bell.putExtra(EXTRA_CATEGORY, REMINDERS);
        views.setOnClickPendingIntent(
                R.id.widget_reminders, PendingIntent.getBroadcast(context, 40, bell, flags));
        views.setInt(R.id.widget_reminders, "setBackgroundColor",
                REMINDERS.equals(selected) ? 0xFF334155 : 0x00000000);

        // One merged speak tap (mic + bot): speak a note or a reminder
        // command; the app acts on it when it opens next.
        Intent bot = new Intent(context, QuickNoteActivity.class);
        bot.putExtra(QuickNoteActivity.EXTRA_CATEGORY, REMINDERS.equals(selected) ? "common" : selected);
        bot.putExtra(QuickNoteActivity.EXTRA_VOICE, true);
        bot.putExtra(QuickNoteActivity.EXTRA_COMMAND, true);
        bot.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        views.setOnClickPendingIntent(
                R.id.widget_bot, PendingIntent.getActivity(context, 6, bot, flags));

        // Reminders chip, right after Office.
        Intent remind = new Intent(context, NotesWidgetProvider.class);
        remind.setAction(ACTION_SELECT);
        remind.putExtra(EXTRA_CATEGORY, REMINDERS);
        views.setOnClickPendingIntent(
                R.id.chip_reminders, PendingIntent.getBroadcast(context, 35, remind, flags));
        views.setInt(R.id.chip_reminders, "setBackgroundColor",
                REMINDERS.equals(selected) ? 0xFF334155 : 0x00000000);

        for (int i = 0; i < CATEGORIES.length; i++) {
            Intent choose = new Intent(context, NotesWidgetProvider.class);
            choose.setAction(ACTION_SELECT);
            choose.putExtra(EXTRA_CATEGORY, CATEGORIES[i]);
            views.setOnClickPendingIntent(
                    CHIPS[i], PendingIntent.getBroadcast(context, 30 + i, choose, flags));
            views.setInt(CHIPS[i], "setBackgroundColor",
                    CATEGORIES[i].equals(selected) ? 0xFF334155 : 0x00000000);
        }

        Intent add = new Intent(context, QuickNoteActivity.class);
        add.putExtra(QuickNoteActivity.EXTRA_CATEGORY, REMINDERS.equals(selected) ? "positive" : selected);
        add.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        views.setOnClickPendingIntent(
                R.id.widget_add, PendingIntent.getActivity(context, 3, add, flags));

        Intent serviceIntent = new Intent(context, NotesWidgetService.class);
        views.setRemoteAdapter(android.R.id.list, serviceIntent);

        // The system fills the tapped item's extras into the template, which
        // needs a mutable PendingIntent on Android 12+.
        int templateFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            templateFlags |= PendingIntent.FLAG_MUTABLE;
        }
        Intent template = REMINDERS.equals(selected)
                ? new Intent(context, MainActivity.class)
                : new Intent(context, NotesListActivity.class);
        views.setPendingIntentTemplate(
                android.R.id.list, PendingIntent.getActivity(context, 4, template, templateFlags));
        views.setEmptyView(android.R.id.list, android.R.id.empty);

        return views;
    }
}
