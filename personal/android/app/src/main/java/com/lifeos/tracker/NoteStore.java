package com.lifeos.tracker;

import android.content.ContentValues;
import android.content.Context;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;

/**
 * Notes written from the home-screen widget.
 *
 * Each note is written straight into the app's SQLite database (so it is
 * there without opening the app) and kept in a small pending queue. If
 * the running app later rewrites the notes table from its in-memory
 * copy, the queue re-adds the note when the app next opens.
 */
public final class NoteStore {

    private static final String PREFS = "lifeos_quick_notes";
    private static final String KEY_PENDING = "pending";

    private NoteStore() { }

    /** Append a note to today's list for a category. */
    public static void append(Context context, String category, String text) {
        append(context, category, text, false);
    }

    /**
     * Append a note; `command` marks one spoken to the widget bot so the
     * app can also act on it (e.g. create a reminder) on its next launch.
     */
    public static void append(Context context, String category, String text, boolean command) {
        String date = today();
        String now = isoNow();

        try {
            insert(context, date, category, text, now);
        } catch (Exception ignored) {
            // Locked or missing database: the pending queue still has it.
        }

        JSONArray pending = readPending(context);
        try {
            JSONObject note = new JSONObject();
            note.put("date", date);
            note.put("category", category);
            note.put("text", text);
            note.put("status", "");
            note.put("command", command);
            note.put("created_at", now);
            note.put("updated_at", now);
            pending.put(note);
        } catch (Exception ignored) {
        }
        writePending(context, pending);
    }

    private static boolean insert(Context context, String date, String category, String text, String now) {
        File file = databaseFile(context);
        if (!file.exists()) return false;

        SQLiteDatabase db = SQLiteDatabase.openDatabase(
                file.getPath(), null, SQLiteDatabase.OPEN_READWRITE);
        try {
            busyTimeout(db, 1500);

            int position = 0;
            Cursor cursor = db.rawQuery(
                    "SELECT COALESCE(MAX(position), -1) + 1 FROM note_items WHERE date = ? AND category = ?",
                    new String[] { date, category });
            try {
                if (cursor.moveToFirst()) position = cursor.getInt(0);
            } finally {
                cursor.close();
            }

            ContentValues values = new ContentValues();
            values.put("id", noteId(date, category, position));
            values.put("date", date);
            values.put("category", category);
            values.put("position", position);
            values.put("text", text);
            values.put("status", "");
            values.put("created_at", now);
            values.put("updated_at", now);

            return db.insertWithOnConflict(
                    "note_items", null, values, SQLiteDatabase.CONFLICT_IGNORE) != -1;
        } finally {
            db.close();
        }
    }

    /** One saved note. */
    public static final class Note {
        public final String id;
        public final int position;
        public final String text;

        Note(String id, int position, String text) {
            this.id = id;
            this.position = position;
            this.text = text;
        }
    }

    /** Today's notes for one category, oldest first. */
    public static java.util.List<Note> todayNotes(Context context, String category) {
        java.util.List<Note> notes = new java.util.ArrayList<>();
        File file = databaseFile(context);
        if (!file.exists()) return notes;

        SQLiteDatabase db = null;
        Cursor cursor = null;
        try {
            db = SQLiteDatabase.openDatabase(file.getPath(), null, SQLiteDatabase.OPEN_READONLY);
            busyTimeout(db, 500);
            cursor = db.rawQuery(
                    "SELECT id, position, text FROM note_items " +
                    "WHERE date = ? AND category = ? ORDER BY position",
                    new String[] { today(), category });
            while (cursor.moveToNext()) {
                notes.add(new Note(cursor.getString(0), cursor.getInt(1), cursor.getString(2)));
            }
        } catch (Exception locked) {
            // Unreadable right now: the widget just shows no notes.
            android.util.Log.w("NoteStore", "todayNotes(" + category + ") failed", locked);
        } finally {
            if (cursor != null) cursor.close();
            if (db != null) db.close();
        }
        return notes;
    }

    public static int countToday(Context context, String category) {
        return todayNotes(context, category).size();
    }

    /** Upcoming reminders ("title · date time") for the widget's bell view. */
    public static java.util.List<String> upcomingReminders(Context context) {
        java.util.List<String> rows = new java.util.ArrayList<>();
        File file = databaseFile(context);
        if (!file.exists()) return rows;

        SQLiteDatabase db = null;
        Cursor cursor = null;
        try {
            db = SQLiteDatabase.openDatabase(file.getPath(), null, SQLiteDatabase.OPEN_READONLY);
            busyTimeout(db, 500);
            cursor = db.rawQuery(
                    "SELECT title, date, time FROM calendar_items " +
                    "WHERE date >= ? ORDER BY date, time LIMIT 50",
                    new String[] { today() });
            while (cursor.moveToNext()) {
                String title = cursor.getString(0);
                String date = cursor.getString(1);
                String time = cursor.getString(2);
                rows.add((title == null || title.isEmpty() ? "Reminder" : title)
                        + (date == null || date.isEmpty() ? "" : " · " + date)
                        + (time == null || time.isEmpty() ? "" : " " + time));
            }
        } catch (Exception locked) {
            android.util.Log.w("NoteStore", "upcomingReminders failed", locked);
        } finally {
            if (cursor != null) cursor.close();
            if (db != null) db.close();
        }
        return rows;
    }

    /** Latest note text for a category today, or "" when there is none. */
    public static String latestToday(Context context, String category) {
        java.util.List<Note> notes = todayNotes(context, category);
        return notes.isEmpty() ? "" : notes.get(notes.size() - 1).text;
    }

    /** Edit a note's text. */
    public static boolean update(Context context, String id, String text) {
        return write(context, "UPDATE note_items SET text = ?, updated_at = ? WHERE id = ?",
                new Object[] { text, isoNow(), id });
    }

    /** Delete a note. */
    public static boolean delete(Context context, String id) {
        return write(context, "DELETE FROM note_items WHERE id = ?", new Object[] { id });
    }

    private static boolean write(Context context, String sql, Object[] args) {
        File file = databaseFile(context);
        if (!file.exists()) return false;

        SQLiteDatabase db = null;
        try {
            db = SQLiteDatabase.openDatabase(file.getPath(), null, SQLiteDatabase.OPEN_READWRITE);
            busyTimeout(db, 1500);
            db.execSQL(sql, args);
            return true;
        } catch (Exception locked) {
            return false;
        } finally {
            if (db != null) db.close();
        }
    }

    /* ── pending queue ─────────────────────────────────────────── */

    public static JSONArray readPending(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        try {
            return new JSONArray(prefs.getString(KEY_PENDING, "[]"));
        } catch (Exception broken) {
            return new JSONArray();
        }
    }

    public static void clearPending(Context context) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit().remove(KEY_PENDING).apply();
    }

    private static void writePending(Context context, JSONArray pending) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit().putString(KEY_PENDING, pending.toString()).apply();
    }

    /* ── helpers ──────────────────────────────────────────────── */

    /**
     * Note id, the same format as noteItemId() in src/data/ids.js.
     * Both sides are tested against src/test/resources/shared-contract.txt.
     */
    static String noteId(String date, String category, int position) {
        return "nt_" + date + "_" + category + "_" + position;
    }

    /**
     * PRAGMA via rawQuery: execSQL rejects statements that return rows,
     * and Android's SQLite wrapper drops the busy timeout otherwise.
     */
    private static void busyTimeout(SQLiteDatabase db, int millis) {
        Cursor cursor = null;
        try {
            cursor = db.rawQuery("PRAGMA busy_timeout = " + millis, null);
            cursor.moveToFirst();
        } catch (Exception ignored) {
        } finally {
            if (cursor != null) cursor.close();
        }
    }

    /**
     * The Capacitor SQLite plugin stores the database as
     * "<name>SQLite.db" in the app's databases folder.
     */
    private static File databaseFile(Context context) {
        File file = context.getDatabasePath("lifeosSQLite.db");
        if (file.exists()) return file;
        return context.getDatabasePath("lifeos");
    }

    public static String today() {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
    }

    private static String isoNow() {
        SimpleDateFormat format = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        format.setTimeZone(TimeZone.getTimeZone("UTC"));
        return format.format(new Date());
    }
}
