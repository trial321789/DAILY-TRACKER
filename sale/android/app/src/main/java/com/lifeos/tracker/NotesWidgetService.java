package com.lifeos.tracker;

import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * Fills the notes widget list: every note saved today for the category
 * chosen in the widget chips, newest first.
 */
public class NotesWidgetService extends RemoteViewsService {

    @Override
    public RemoteViewsFactory onGetViewFactory(Intent intent) {
        return new NotesFactory(getApplicationContext());
    }

    private static class NotesFactory implements RemoteViewsService.RemoteViewsFactory {

        private final Context context;
        private final List<NoteStore.Note> notes = new ArrayList<>();
        private String category = "positive";

        NotesFactory(Context context) {
            this.context = context;
        }

        @Override
        public void onCreate() { }

        @Override
        public void onDataSetChanged() {
            category = NotesWidgetProvider.selected(context);
            List<NoteStore.Note> today = NoteStore.todayNotes(context, category);
            Collections.reverse(today); // newest first
            notes.clear();
            notes.addAll(today);
        }

        @Override
        public void onDestroy() {
            notes.clear();
        }

        @Override
        public int getCount() {
            return notes.size();
        }

        @Override
        public RemoteViews getViewAt(int position) {
            if (position < 0 || position >= notes.size()) return null;

            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.notes_widget_item);
            views.setTextViewText(R.id.widget_note_item, notes.get(position).text);

            Intent fillIn = new Intent();
            fillIn.putExtra(NotesListActivity.EXTRA_CATEGORY, category);
            views.setOnClickFillInIntent(R.id.widget_note_item, fillIn);
            return views;
        }

        @Override
        public RemoteViews getLoadingView() {
            return null;
        }

        @Override
        public int getViewTypeCount() {
            return 1;
        }

        @Override
        public long getItemId(int position) {
            return position;
        }

        @Override
        public boolean hasStableIds() {
            return false;
        }
    }
}
