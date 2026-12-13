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
 * Home-screen "Quick notes" widget: one row per note type with today's
 * count and latest note. A row opens the day's list (drill-down) and the
 * mic opens voice entry.
 */
public class NotesWidgetProvider extends AppWidgetProvider {

    static final String[] CATEGORIES = { "positive", "improve", "common", "learned", "office" };

    private static final int[] ROWS = {
        R.id.row_positive, R.id.row_improve, R.id.row_common, R.id.row_learned, R.id.row_office
    };

    private static final int[] PREVIEWS = {
        R.id.preview_positive, R.id.preview_improve, R.id.preview_common,
        R.id.preview_learned, R.id.preview_office
    };

    private static final int[] COUNTS = {
        R.id.count_positive, R.id.count_improve, R.id.count_common,
        R.id.count_learned, R.id.count_office
    };

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] appWidgetIds) {
        for (int id : appWidgetIds) manager.updateAppWidget(id, buildViews(context));
    }

    /** Refresh every placed widget (after a note changes). */
    public static void updateAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        ComponentName widget = new ComponentName(context, NotesWidgetProvider.class);
        for (int id : manager.getAppWidgetIds(widget)) {
            manager.updateAppWidget(id, buildViews(context));
        }
    }

    private static RemoteViews buildViews(Context context) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.notes_widget);

        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }

        Intent open = new Intent(context, MainActivity.class);
        views.setOnClickPendingIntent(
                R.id.widget_title, PendingIntent.getActivity(context, 1, open, flags));

        Intent mic = new Intent(context, QuickNoteActivity.class);
        mic.putExtra(QuickNoteActivity.EXTRA_VOICE, true);
        mic.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        views.setOnClickPendingIntent(
                R.id.widget_mic, PendingIntent.getActivity(context, 2, mic, flags));

        for (int i = 0; i < CATEGORIES.length; i++) {
            Intent list = new Intent(context, NotesListActivity.class);
            list.putExtra(NotesListActivity.EXTRA_CATEGORY, CATEGORIES[i]);
            list.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            views.setOnClickPendingIntent(
                    ROWS[i], PendingIntent.getActivity(context, 20 + i, list, flags));

            String latest = NoteStore.latestToday(context, CATEGORIES[i]);
            views.setTextViewText(PREVIEWS[i], latest.isEmpty() ? "Tap to add" : latest);
            views.setTextViewText(COUNTS[i], String.valueOf(NoteStore.countToday(context, CATEGORIES[i])));
        }

        return views;
    }
}
