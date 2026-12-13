package com.lifeos.tracker;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Lets the app pick up notes written from the home-screen widget while
 * it was closed (they are written to SQLite directly and queued here so
 * an in-memory rewrite cannot lose them).
 */
@CapacitorPlugin(name = "QuickNotes")
public class QuickNotesPlugin extends Plugin {

    @PluginMethod
    public void takePending(PluginCall call) {
        JSObject result = new JSObject();
        JSArray notes = new JSArray();
        org.json.JSONArray pending = NoteStore.readPending(getContext());
        for (int i = 0; i < pending.length(); i++) {
            try {
                notes.put(pending.getJSONObject(i));
            } catch (Exception ignored) {
            }
        }
        result.put("notes", notes);
        call.resolve(result);
    }

    @PluginMethod
    public void clearPending(PluginCall call) {
        NoteStore.clearPending(getContext());
        call.resolve();
    }

    /** Open the quick note dialog (also usable from the app itself). */
    @PluginMethod
    public void openQuickNote(PluginCall call) {
        android.content.Intent intent = new android.content.Intent(getContext(), QuickNoteActivity.class);
        intent.putExtra(QuickNoteActivity.EXTRA_CATEGORY, call.getString("category", "common"));
        intent.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    }
}
