package com.lifeos.tracker;

import static org.junit.Assert.assertNotNull;

import android.content.Context;
import android.content.Intent;
import android.widget.FrameLayout;
import android.widget.RemoteViews;

import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;

import org.junit.Test;
import org.junit.runner.RunWith;

/**
 * Smoke tests for the two most crash-prone native pieces: the widget
 * RemoteViews layout and the alarm screen.
 */
@RunWith(AndroidJUnit4.class)
public class NativeSmokeTest {

    private Context context() {
        return InstrumentationRegistry.getInstrumentation().getTargetContext();
    }

    @Test
    public void theNotesWidgetLayoutInflates() {
        Context context = context();
        RemoteViews views = NotesWidgetProvider.buildViews(context);
        assertNotNull(views);

        FrameLayout parent = new FrameLayout(context);
        assertNotNull("RemoteViews must inflate without throwing", views.apply(context, parent));
    }

    @Test
    public void theAlarmScreenStarts() {
        Context context = context();
        Intent intent = new Intent(context, AlarmActivity.class);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        intent.putExtra(AlarmReceiver.EXTRA_TITLE, "Test water");
        intent.putExtra(AlarmReceiver.EXTRA_BODY, "9:00 AM - Drink water.");
        intent.putExtra(AlarmReceiver.EXTRA_TYPE, "water");

        try (ActivityScenario<AlarmActivity> scenario = ActivityScenario.launch(intent)) {
            scenario.onActivity(
                activity -> assertNotNull(activity.findViewById(android.R.id.content))
            );
        }
    }
}
