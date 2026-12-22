package com.lifeos.tracker;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.util.HashSet;
import java.util.Set;

/**
 * The request / notification codes must be stable and must not collide:
 * colliding PendingIntents silently replace each other's alarms.
 */
public class AlarmCodesTest {

    @Test
    public void codesAreStableAndAboveTheNotificationRange() {
        assertEquals(AlarmPlugin.codeFor("water-2026-12-16-9"), AlarmPlugin.codeFor("water-2026-12-16-9"));
        assertTrue(AlarmPlugin.codeFor("anything") >= 10000);
        assertTrue(AlarmPlugin.codeFor("") >= 10000);
    }

    @Test
    public void codesDoNotCollideForAFullMonthOfHealthAlarms() {
        Set<Integer> codes = new HashSet<>();
        int expected = 0;

        for (int day = 1; day <= 31; day++) {
            for (int hour = 0; hour < 24; hour++) {
                for (String type : new String[] { "water", "break", "custom-x" }) {
                    codes.add(AlarmPlugin.codeFor(type + "-2026-12-" + day + "-" + hour + "-0"));
                    expected++;
                }
            }
        }

        assertEquals(expected, codes.size());
    }
}
