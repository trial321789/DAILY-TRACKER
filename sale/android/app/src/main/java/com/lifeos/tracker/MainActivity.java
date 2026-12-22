package com.lifeos.tracker;

import android.content.Intent;
import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    /**
     * Set when a notification Yes/No tap starts or resumes the app while
     * it is not visible. AppControl consumes it once the action has been
     * saved, then sends the task back to the background.
     */
    private boolean minimizeAfterAction = false;
    private boolean resumed = false;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(UpdaterPlugin.class);
        registerPlugin(AppControlPlugin.class);
        registerPlugin(NotificationCleanupPlugin.class);
        registerPlugin(AlarmPlugin.class);
        registerPlugin(QuickNotesPlugin.class);
        registerPlugin(VoicePlugin.class);
        registerPlugin(StepsPlugin.class);
        registerPlugin(FilesPlugin.class);
        registerPlugin(GoogleAuthPlugin.class);

        minimizeAfterAction = isNotificationAction(getIntent());
        super.onCreate(savedInstanceState);

        // Widgets keep their old views across app updates until the
        // provider refreshes them; do it on every app start.
        try {
            NotesWidgetProvider.updateAll(this);
        } catch (Exception ignored) {
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        // A tap while the app is already in front should not minimize it.
        if (isNotificationAction(intent) && !resumed) minimizeAfterAction = true;
        super.onNewIntent(intent);
        setIntent(intent);
    }

    @Override
    public void onResume() {
        super.onResume();
        resumed = true;
    }

    @Override
    public void onPause() {
        resumed = false;
        super.onPause();
    }

    /** True once, then resets: called by AppControl after handling an action. */
    public boolean consumeMinimizeRequest() {
        boolean value = minimizeAfterAction;
        minimizeAfterAction = false;
        return value;
    }

    /** Yes/No style action buttons carry this extra; a plain tap does not. */
    private static boolean isNotificationAction(Intent intent) {
        if (intent == null) return false;
        String action = intent.getStringExtra("LocalNotificationUserAction");
        return action != null && !"tap".equals(action);
    }
}
