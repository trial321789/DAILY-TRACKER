package com.lifeos.tracker;

import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;

import java.util.ArrayList;

/**
 * Thin wrapper around Android's speech recognizer, shared by the
 * Capacitor Voice plugin and the widget activities.
 */
public class VoiceRecognizer {

    public interface Callback {
        void onPartial(String text);
        void onResult(String text);
        void onError(String message);
    }

    private final Context context;
    private SpeechRecognizer recognizer;
    private Callback callback;

    public VoiceRecognizer(Context context) {
        this.context = context;
    }

    public boolean isAvailable() {
        return SpeechRecognizer.isRecognitionAvailable(context);
    }

    public void start(String language, Callback callback) {
        this.callback = callback;

        if (!isAvailable()) {
            callback.onError("Speech recognition is not available on this device");
            return;
        }

        if (recognizer == null) {
            recognizer = SpeechRecognizer.createSpeechRecognizer(context);
            recognizer.setRecognitionListener(new Listener());
        }

        Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, language == null ? "en-IN" : language);
        intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);

        recognizer.startListening(intent);
    }

    public void stop() {
        if (recognizer != null) recognizer.stopListening();
    }

    public void destroy() {
        if (recognizer != null) {
            recognizer.destroy();
            recognizer = null;
        }
        callback = null;
    }

    /** Language shared by every voice entry point in the app. */
    public static String language(Context context) {
        return context.getSharedPreferences("lifeos_voice", Context.MODE_PRIVATE)
                .getString("language", "en-IN");
    }

    public static void setLanguage(Context context, String language) {
        context.getSharedPreferences("lifeos_voice", Context.MODE_PRIVATE)
                .edit().putString("language", language).apply();
    }

    private class Listener implements RecognitionListener {

        @Override public void onReadyForSpeech(Bundle params) { }
        @Override public void onBeginningOfSpeech() { }
        @Override public void onRmsChanged(float rmsdB) { }
        @Override public void onBufferReceived(byte[] buffer) { }
        @Override public void onEndOfSpeech() { }
        @Override public void onEvent(int eventType, Bundle params) { }

        @Override
        public void onPartialResults(Bundle partialResults) {
            String text = firstResult(partialResults);
            if (text != null && callback != null) callback.onPartial(text);
        }

        @Override
        public void onResults(Bundle results) {
            String text = firstResult(results);
            if (callback != null) {
                if (text == null || text.isEmpty()) callback.onError("Nothing was heard");
                else callback.onResult(text);
            }
        }

        @Override
        public void onError(int error) {
            if (callback != null) callback.onError(message(error));
        }

        private String firstResult(Bundle bundle) {
            if (bundle == null) return null;
            ArrayList<String> matches = bundle.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
            return matches == null || matches.isEmpty() ? null : matches.get(0);
        }

        private String message(int error) {
            switch (error) {
                case SpeechRecognizer.ERROR_NO_MATCH:
                case SpeechRecognizer.ERROR_SPEECH_TIMEOUT:
                    return "Nothing was heard";
                case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS:
                    return "Microphone permission denied";
                case SpeechRecognizer.ERROR_NETWORK:
                case SpeechRecognizer.ERROR_NETWORK_TIMEOUT:
                    return "Speech recognition needs a network connection";
                case SpeechRecognizer.ERROR_RECOGNIZER_BUSY:
                    return "Speech recognizer is busy";
                default:
                    return "Speech recognition failed (code " + error + ")";
            }
        }
    }
}
