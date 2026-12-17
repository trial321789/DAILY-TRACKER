package com.lifeos.tracker;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;

/**
 * The native side of the shared contract: NoteStore.noteId must match
 * the JS noteItemId, checked against the same fixture file
 * (src/test/resources/shared-contract.txt) that the JS test reads.
 */
public class SharedContractTest {

    @Test
    public void noteIdsMatchTheSharedContract() throws Exception {
        InputStream stream = getClass().getClassLoader().getResourceAsStream("shared-contract.txt");
        assertNotNull("shared-contract.txt is missing from the test resources", stream);

        int cases = 0;
        try (BufferedReader reader = new BufferedReader(
                new InputStreamReader(stream, StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) {
                line = line.trim();
                if (line.isEmpty() || line.startsWith("#")) continue;

                String[] parts = line.split("\\|");
                assertEquals("bad contract line: " + line, 4, parts.length);

                String date = parts[0];
                String category = parts[1];
                int position = Integer.parseInt(parts[2]);
                String expected = parts[3];

                assertEquals(expected, NoteStore.noteId(date, category, position));
                cases++;
            }
        }

        assertTrue("expected at least 4 contract cases", cases >= 4);
    }
}
