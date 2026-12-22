import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { noteItemId } from '../src/data/ids.js';

// The Java side (NoteStore.noteId) reads the same file, so the two
// implementations cannot drift apart silently.
const CONTRACT = new URL('../android/app/src/test/resources/shared-contract.txt', import.meta.url);

function cases() {
  return readFileSync(CONTRACT, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'))
    .map((line) => {
      const [date, category, position, expected] = line.split('|');
      return { date, category, position: Number(position), expected };
    });
}

test('the note id format matches the native contract', () => {
  const rows = cases();
  assert.ok(rows.length >= 4);

  for (const row of rows) {
    assert.equal(
      noteItemId(row.date, row.category, row.position),
      row.expected,
      `${row.date} ${row.category} ${row.position}`
    );
  }
});
