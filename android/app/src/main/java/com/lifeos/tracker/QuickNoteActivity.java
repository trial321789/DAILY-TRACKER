package com.lifeos.tracker;

import android.app.Activity;
import android.graphics.Typeface;
import android.os.Bundle;
import android.view.Gravity;
import android.view.inputmethod.InputMethodManager;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * Small dialog opened from the widget to type one note. Saving writes it
 * to the app database in the background and refreshes the widget.
 */
public class QuickNoteActivity extends Activity {

    public static final String EXTRA_CATEGORY = "category";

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

        TextView title = new TextView(this);
        title.setText("New " + label(category) + " note");
        title.setTextSize(18);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        layout.addView(title);

        EditText input = new EditText(this);
        input.setHint("Type the note…");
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
        save.setOnClickListener((view) -> {
            String text = input.getText().toString().trim();
            if (!text.isEmpty()) {
                NoteStore.append(this, finalCategory, text);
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
