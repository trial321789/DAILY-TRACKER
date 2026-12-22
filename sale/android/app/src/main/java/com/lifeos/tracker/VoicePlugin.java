package com.lifeos.tracker;

import android.Manifest;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * Voice to text for the app: `listen({ language })` resolves with the
 * transcript. English and Tamil are supported by the system recognizer;
 * Tanglish is spoken Tamil, so it uses the Tamil recognizer.
 */
@CapacitorPlugin(
    name = "Voice",
    permissions = @Permission(
        alias = "microphone",
        strings = { Manifest.permission.RECORD_AUDIO }
    )
)
public class VoicePlugin extends Plugin {

    private VoiceRecognizer voice;
    private PluginCall pending;

    @PluginMethod
    public void listen(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            requestPermissionForAlias("microphone", call, "micCallback");
            return;
        }
        start(call);
    }

    @PermissionCallback
    private void micCallback(PluginCall call) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) start(call);
        else call.reject("Microphone permission denied");
    }

    private void start(PluginCall call) {
        if (pending != null) {
            pending.reject("Voice input is already running");
            pending = null;
        }
        pending = call;

        String language = call.getString("language", "en-IN");
        getActivity().runOnUiThread(() -> {
            if (voice == null) voice = new VoiceRecognizer(getContext());
            voice.start(language, new VoiceRecognizer.Callback() {
                @Override
                public void onPartial(String text) {
                    JSObject data = new JSObject();
                    data.put("text", text);
                    notifyListeners("partial", data, true);
                }

                @Override
                public void onResult(String text) {
                    if (pending == null) return;
                    JSObject result = new JSObject();
                    result.put("text", text);
                    result.put("language", language);
                    pending.resolve(result);
                    pending = null;
                }

                @Override
                public void onError(String message) {
                    if (pending == null) return;
                    pending.reject(message);
                    pending = null;
                }
            });
        });
    }

    @Override
    protected void handleOnDestroy() {
        if (voice != null) {
            voice.destroy();
            voice = null;
        }
        super.handleOnDestroy();
    }
}
