package com.lifeos.tracker;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Sends the app back to the background after a notification Yes/No tap,
 * so the action only updates data instead of leaving the app open.
 * A tap that started the app from cold, or arrived while it was not
 * visible, is minimized; an action taken with the app already in front
 * leaves it where it is.
 */
@CapacitorPlugin(name = "AppControl")
public class AppControlPlugin extends Plugin {

    @PluginMethod
    public void moveToBackground(PluginCall call) {
        if (getActivity() instanceof MainActivity) {
            MainActivity activity = (MainActivity) getActivity();
            if (activity.consumeMinimizeRequest()) {
                activity.runOnUiThread(() -> activity.moveTaskToBack(true));
            }
        }
        call.resolve();
    }
}
