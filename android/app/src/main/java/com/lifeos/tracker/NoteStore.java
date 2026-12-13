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
            db.execSQL("PRAGMA busy_timeout = 1500");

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
            values.put("id", "nt_" + date + "_" + category + "_" + position);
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

    /** Latest note text for a category, or "" when the database is unreadable. */
    public static String latest(Context context, String category) {
        File file = databaseFile(context);
        if (!file.exists()) return "";

        SQLiteDatabase db = null;
        Cursor cursor = null;
        try {
            db = SQLiteDatabase.openDatabase(
                    file.getPath(), null, SQLiteDatabase.OPEN_READONLY);
            db.execSQL("PRAGMA busy_timeout = 500");
            cursor = db.rawQuery(
                    "SELECT text FROM note_items WHERE category = ? AND text <> '' " +
                    "ORDER BY date DESC, position DESC LIMIT 1",
                    new String[] { category });
            return cursor.moveToFirst() ? String.valueOf(cursor.getString(0)) : "";
        } catch (Exception locked) {
            return "";
        } finally {
            if (cursor != null) cursor.close();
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
