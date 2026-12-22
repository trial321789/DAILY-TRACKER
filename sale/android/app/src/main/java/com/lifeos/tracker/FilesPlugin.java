package com.lifeos.tracker;

import android.app.Activity;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;

import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileWriter;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * Files the user can reach outside the app sandbox.
 *
 *   saveText: write a generated file to public Downloads (overwriting the
 *             previous file of the same name, so backups do not pile up).
 *   pickText: let the user choose a text file with the system picker and
 *             return its contents (used to restore a backup).
 */
@CapacitorPlugin(name = "Files")
public class FilesPlugin extends Plugin {

    @PluginMethod
    public void saveText(PluginCall call) {
        String name = call.getString("name", "daily-tracker.csv");
        String content = call.getString("content", "");
        String mime = call.getString("mime", "text/csv");

        try {
            JSObject result = new JSObject();

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                Uri collection = MediaStore.Downloads.EXTERNAL_CONTENT_URI;
                Uri uri = findDownload(collection, name);

                if (uri == null) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
                    values.put(MediaStore.MediaColumns.MIME_TYPE, mime);
                    values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                    uri = getContext().getContentResolver().insert(collection, values);
                }
                if (uri == null) throw new IllegalStateException("Could not create the file");

                try (OutputStream out = getContext().getContentResolver().openOutputStream(uri, "wt")) {
                    out.write(content.getBytes(StandardCharsets.UTF_8));
                }
                result.put("path", "Downloads/" + name);
            } else {
                File dir = getContext().getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                File file = new File(dir, name);
                try (FileWriter writer = new FileWriter(file)) {
                    writer.write(content);
                }
                result.put("path", file.getAbsolutePath());
            }

            call.resolve(result);
        } catch (Exception error) {
            call.reject("Could not save the file: " + error.getMessage());
        }
    }

    private Uri findDownload(Uri collection, String name) {
        String[] projection = { MediaStore.MediaColumns._ID };
        String selection = MediaStore.MediaColumns.DISPLAY_NAME + "=?";
        String[] args = { name };

        try (Cursor cursor = getContext().getContentResolver()
                .query(collection, projection, selection, args, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                return ContentUris.withAppendedId(collection, cursor.getLong(0));
            }
        }
        return null;
    }

    /**
     * Hand a generated file to the Android share sheet, so the user can
     * mail it, save it to Drive, or send it anywhere.
     */
    @PluginMethod
    public void shareText(PluginCall call) {
        String name = call.getString("name", "daily-tracker-backup.json");
        String content = call.getString("content", "");
        String mime = call.getString("mime", "application/json");

        try {
            File dir = new File(getContext().getCacheDir(), "share");
            if (!dir.exists() && !dir.mkdirs()) {
                throw new IllegalStateException("Could not create the share folder");
            }
            File file = new File(dir, name);
            try (FileWriter writer = new FileWriter(file)) {
                writer.write(content);
            }

            Uri uri = FileProvider.getUriForFile(
                    getContext(),
                    getContext().getPackageName() + ".fileprovider",
                    file
            );

            Intent intent = new Intent(Intent.ACTION_SEND);
            intent.setType(mime);
            intent.putExtra(Intent.EXTRA_STREAM, uri);
            intent.putExtra(Intent.EXTRA_SUBJECT, "Daily Tracker backup");
            intent.putExtra(Intent.EXTRA_TEXT, "Daily Tracker backup attached.");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

            Intent chooser = Intent.createChooser(intent, "Share backup");
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(chooser);

            JSObject result = new JSObject();
            result.put("path", file.getAbsolutePath());
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Could not share the backup: " + error.getMessage());
        }
    }

    @PluginMethod
    public void pickText(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        startActivityForResult(call, intent, "pickTextResult");
    }

    @ActivityCallback
    private void pickTextResult(PluginCall call, ActivityResult result) {
        if (call == null) return;

        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null || data.getData() == null) {
            call.reject("No file picked");
            return;
        }

        Uri uri = data.getData();
        try (InputStream in = getContext().getContentResolver().openInputStream(uri);
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8192];
            int read;
            while ((read = in.read(buffer)) != -1) out.write(buffer, 0, read);

            JSObject response = new JSObject();
            response.put("text", out.toString(StandardCharsets.UTF_8.name()));
            response.put("name", uri.getLastPathSegment() == null ? "" : uri.getLastPathSegment());
            call.resolve(response);
        } catch (Exception error) {
            call.reject("Could not read the file: " + error.getMessage());
        }
    }
}
