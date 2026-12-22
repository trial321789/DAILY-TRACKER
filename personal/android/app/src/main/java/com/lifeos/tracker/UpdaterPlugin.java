package com.lifeos.tracker;

import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.SystemClock;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Self-update support: the app downloads the newest APK from the
 * published release and hands it to the system package installer
 * (the user confirms the install).
 */
@CapacitorPlugin(name = "Updater")
public class UpdaterPlugin extends Plugin {

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        String url = call.getString("url");
        if (url == null || url.isEmpty()) {
            call.reject("url is required");
            return;
        }

        new Thread(() -> {
            try {
                File dir = new File(getContext().getCacheDir(), "updates");
                if (!dir.exists() && !dir.mkdirs()) {
                    throw new IllegalStateException("cannot create the update cache directory");
                }
                File apk = new File(dir, "lifeos-update.apk");

                HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
                connection.setInstanceFollowRedirects(true);
                connection.setConnectTimeout(15000);
                connection.setReadTimeout(60000);
                connection.setRequestProperty("User-Agent", "LifeOS-Updater");

                long total = connection.getContentLengthLong();
                long received = 0;
                long lastReport = 0;
                try (InputStream in = connection.getInputStream();
                     FileOutputStream out = new FileOutputStream(apk)) {
                    byte[] buffer = new byte[16384];
                    int read;
                    while ((read = in.read(buffer)) != -1) {
                        out.write(buffer, 0, read);
                        received += read;
                        long now = SystemClock.elapsedRealtime();
                        if (now - lastReport >= 250) {
                            lastReport = now;
                            reportProgress(received, total);
                        }
                    }
                } finally {
                    connection.disconnect();
                }
                reportProgress(received, total > 0 ? total : received);

                getActivity().runOnUiThread(() -> {
                    try {
                        install(apk);
                        JSObject result = new JSObject();
                        result.put("path", apk.getAbsolutePath());
                        call.resolve(result);
                    } catch (Exception error) {
                        call.reject(error.getMessage());
                    }
                });
            } catch (Exception error) {
                getActivity().runOnUiThread(() ->
                    call.reject("Update download failed: " + error.getMessage()));
            }
        }).start();
    }

    private void reportProgress(long received, long total) {
        JSObject data = new JSObject();
        data.put("received", received);
        data.put("total", total);
        data.put("percent", total > 0 ? Math.min(100, Math.round(received * 100.0 / total)) : -1);
        getActivity().runOnUiThread(() -> notifyListeners("downloadProgress", data));
    }

    private void install(File apk) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                && !getContext().getPackageManager().canRequestPackageInstalls()) {
            Intent settings = new Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + getContext().getPackageName())
            );
            settings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(settings);
            throw new IllegalStateException(
                "Allow 'Install unknown apps' for Daily Tracker, then reopen the app"
            );
        }

        Uri uri = FileProvider.getUriForFile(
            getContext(),
            getContext().getPackageName() + ".fileprovider",
            apk
        );
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(uri, "application/vnd.android.package-archive");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
    }
}
