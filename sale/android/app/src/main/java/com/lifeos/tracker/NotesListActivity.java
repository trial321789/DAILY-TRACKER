package com.lifeos.tracker;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import java.util.List;

/**
 * Drill-down for one note type: today's notes with edit / delete on the
 * right, an add field at the top and a mic for voice entry.
 */
public class NotesListActivity extends Activity {

    public static final String EXTRA_CATEGORY = "category";
    private static final int MIC_REQUEST = 41;

    private String category = "common";
    private LinearLayout list;
    private EditText input;
    private TextView titleView;
    private Button micButton;
    private VoiceRecognizer voice;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        String extra = getIntent().getStringExtra(EXTRA_CATEGORY);
        if (extra != null && !extra.isEmpty()) category = extra;

        float density = getResources().getDisplayMetrics().density;
        int pad = (int) (16 * density);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.parseColor("#0f172a"));
        root.setPadding(pad, pad, pad, pad);

        LinearLayout header = new LinearLayout(this);
        header.setGravity(Gravity.CENTER_VERTICAL);

        titleView = new TextView(this);
        titleView.setTextSize(20);
        titleView.setTypeface(Typeface.DEFAULT_BOLD);
        titleView.setTextColor(Color.WHITE);
        titleView.setLayoutParams(new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f));
        header.addView(titleView);

        Button language = new Button(this);
        language.setText("EN/த");
        language.setOnClickListener((view) -> {
            String next = VoiceRecognizer.language(this).equals("ta-IN") ? "en-IN" : "ta-IN";
            VoiceRecognizer.setLanguage(this, next);
            Toast.makeText(this, next.equals("ta-IN") ? "Tamil voice" : "English voice", Toast.LENGTH_SHORT).show();
        });
        header.addView(language);

        micButton = new Button(this);
        micButton.setText("Mic");
        micButton.setOnClickListener((view) -> startVoice());
        header.addView(micButton);

        root.addView(header);

        // Add first, then the saved notes below it.
        LinearLayout addRow = new LinearLayout(this);
        addRow.setGravity(Gravity.CENTER_VERTICAL);
        addRow.setPadding(0, pad / 2, 0, pad / 2);

        input = new EditText(this);
        input.setHint("Add a note…");
        input.setTextColor(Color.WHITE);
        input.setHintTextColor(Color.parseColor("#94a3b8"));
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        input.setImeOptions(android.view.inputmethod.EditorInfo.IME_ACTION_DONE);
        input.setLayoutParams(new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f));
        addRow.addView(input);

        Button add = new Button(this);
        add.setText("Add");

        Runnable save = () -> {
            String text = input.getText().toString().trim();
            if (text.isEmpty()) return;
            NoteStore.append(this, category, text);
            input.setText("");
            refresh();
        };
        add.setOnClickListener((view) -> save.run());
        input.setOnEditorActionListener((view, actionId, event) -> {
            if (actionId == android.view.inputmethod.EditorInfo.IME_ACTION_DONE) {
                save.run();
                return true;
            }
            return false;
        });
        addRow.addView(add);
        root.addView(addRow);

        TextView listTitle = new TextView(this);
        listTitle.setText("Saved today");
        listTitle.setTextColor(Color.parseColor("#94a3b8"));
        listTitle.setTextSize(12);
        root.addView(listTitle);

        ScrollView scroll = new ScrollView(this);
        LinearLayout.LayoutParams scrollParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f);
        scrollParams.topMargin = pad / 4;
        scroll.setLayoutParams(scrollParams);

        list = new LinearLayout(this);
        list.setOrientation(LinearLayout.VERTICAL);
        scroll.addView(list);
        root.addView(scroll);

        setContentView(root);
        refresh();
    }

    private void refresh() {
        if (list == null) return;
        list.removeAllViews();

        List<NoteStore.Note> notes = NoteStore.todayNotes(this, category);
        titleView.setText(label(category) + " · " + notes.size());

        if (notes.isEmpty()) {
            TextView empty = new TextView(this);
            empty.setText("No notes today. Add one above.");
            empty.setTextColor(Color.parseColor("#94a3b8"));
            empty.setPadding(0, 8, 0, 8);
            list.addView(empty);
            return;
        }

        java.util.Collections.reverse(notes);
        for (NoteStore.Note note : notes) {
            // Newest first.
            LinearLayout row = new LinearLayout(this);
            row.setGravity(Gravity.CENTER_VERTICAL);
            row.setPadding(0, 6, 0, 6);

            TextView text = new TextView(this);
            text.setText(note.text);
            text.setTextColor(Color.WHITE);
            text.setTextSize(15);
            text.setLayoutParams(new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f));
            row.addView(text);

            Button edit = new Button(this);
            edit.setText("Edit");
            edit.setOnClickListener((view) -> editNote(note));
            row.addView(edit);

            Button delete = new Button(this);
            delete.setText("Del");
            delete.setOnClickListener((view) -> deleteNote(note));
            row.addView(delete);

            list.addView(row);

            View divider = new View(this);
            divider.setBackgroundColor(Color.parseColor("#334155"));
            divider.setMinimumHeight(1);
            list.addView(divider);
        }

        NotesWidgetProvider.updateAll(this);
    }

    private void editNote(NoteStore.Note note) {
        EditText field = new EditText(this);
        field.setText(note.text);
        field.setSelection(note.text.length());

        new AlertDialog.Builder(this)
                .setTitle("Edit note")
                .setView(field)
                .setPositiveButton("Save", (dialog, which) -> {
                    String text = field.getText().toString().trim();
                    if (!text.isEmpty() && !text.equals(note.text)) {
                        NoteStore.update(this, note.id, text);
                        refresh();
                    }
                })
                .setNegativeButton("Cancel", null)
                .show();
    }

    private void deleteNote(NoteStore.Note note) {
        new AlertDialog.Builder(this)
                .setTitle("Delete this note?")
                .setMessage(note.text)
                .setPositiveButton("Delete", (dialog, which) -> {
                    NoteStore.delete(this, note.id);
                    refresh();
                })
                .setNegativeButton("Cancel", null)
                .show();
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
                Toast.makeText(NotesListActivity.this, message, Toast.LENGTH_SHORT).show();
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
