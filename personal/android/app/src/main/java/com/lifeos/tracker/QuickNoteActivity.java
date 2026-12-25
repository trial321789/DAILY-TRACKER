package com.lifeos.tracker;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.graphics.Typeface;
import android.os.Bundle;
import android.view.Gravity;
import android.view.inputmethod.InputMethodManager;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

/**
 * Small dialog opened from the widget to type or speak one note.
 * Saving writes it to the app database in the background and refreshes
 * the widget.
 */
public class QuickNoteActivity extends Activity {

    public static final String EXTRA_CATEGORY = "category";
    public static final String EXTRA_VOICE = "voice";
    public static final String EXTRA_COMMAND = "command";
    private static final int MIC_REQUEST = 42;

    private EditText input;
    private Button micButton;
    private VoiceRecognizer voice;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        String category = getIntent().getStringExtra(EXTRA_CATEGORY);
        if (category == null || category.isEmpty()) category = "common";

        float density = getResources().getDisplayMetrics().density;
        int pad = (int) (20 * density);

        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setPadding(pad, pad, pad, pad);

        LinearLayout header = new LinearLayout(this);
        header.setGravity(Gravity.CENTER_VERTICAL);

        boolean commandMode = getIntent().getBooleanExtra(EXTRA_COMMAND, false);

        TextView title = new TextView(this);
        title.setText(commandMode ? "Bot — speak or type" : "New " + label(category) + " note");
        title.setTextSize(18);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setLayoutParams(new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f));
        header.addView(title);

        micButton = new Button(this);
        micButton.setText("Mic");
        micButton.setOnClickListener((view) -> startVoice());
        header.addView(micButton);

        layout.addView(header);

        input = new EditText(this);
        input.setHint(commandMode
                ? "Say or type a note or reminder, e.g. 6pm market"
                : "Type the note…");
        input.setMinLines(3);
        input.setGravity(Gravity.TOP | Gravity.START);
        LinearLayout.LayoutParams inputParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT);
        inputParams.topMargin = pad / 2;
        input.setLayoutParams(inputParams);
        layout.addView(input);

        LinearLayout actions = new LinearLayout(this);
        actions.setGravity(Gravity.END);
        LinearLayout.LayoutParams actionsParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT);
        actionsParams.topMargin = pad / 2;
        actions.setLayoutParams(actionsParams);

        Button cancel = new Button(this);
        cancel.setText("Cancel");
        cancel.setOnClickListener((view) -> finish());
        actions.addView(cancel);

        Button save = new Button(this);
        save.setText("Save");
        String finalCategory = category;
        boolean command = getIntent().getBooleanExtra(EXTRA_COMMAND, false);
        save.setOnClickListener((view) -> {
            String text = input.getText().toString().trim();
            if (!text.isEmpty()) {
                NoteStore.append(this, finalCategory, text, command);
                NotesWidgetProvider.updateAll(this);
            }
            finish();
        });
        actions.addView(save);

        layout.addView(actions);
        setContentView(layout);

        input.requestFocus();
        input.postDelayed(() -> {
            try {
                InputMethodManager keyboard =
                        (InputMethodManager) getSystemService(INPUT_METHOD_SERVICE);
                keyboard.showSoftInput(input, InputMethodManager.SHOW_IMPLICIT);
            } catch (Exception ignored) {
            }
        }, 200);

        if (getIntent().getBooleanExtra(EXTRA_VOICE, false)) {
            input.postDelayed(this::startVoice, 400);
        }
    }

    private void startVoice() {
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, MIC_REQUEST);
            return;
        }

        if (voice == null) voice = new VoiceRecognizer(this);
        micButton.setText("● listening");
        voice.start(VoiceRecognizer.language(this), new VoiceRecognizer.Callback() {
            @Override
            public void onPartial(String text) {
                input.setText(text);
            }

            @Override
            public void onResult(String text) {
                micButton.setText("Mic");
                input.setText(text);
                input.setSelection(text.length());
            }

            @Override
            public void onError(String message) {
                micButton.setText("Mic");
                Toast.makeText(QuickNoteActivity.this, message, Toast.LENGTH_SHORT).show();
            }
        });
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == MIC_REQUEST && grantResults.length > 0
                && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
            startVoice();
        }
    }

    @Override
    protected void onDestroy() {
        if (voice != null) {
            voice.destroy();
            voice = null;
        }
        super.onDestroy();
    }

    private static String label(String category) {
        switch (category) {
            case "positive": return "Positive";
            case "improve": return "Improve";
            case "learned": return "Learned";
            case "office": return "Office";
            default: return "Common";
        }
    }
}
