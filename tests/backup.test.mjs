import test from 'node:test';
import assert from 'node:assert/strict';

import { buildBackup, parseBackup, BACKUP_APP } from '../src/backup.js';

test('a backup round-trips every table', () => {
  const tables = {
    tasks: [{ id: 't1', area: 'Wake up' }],
    tracker_entries: [{ id: 'e1' }],
    settings: []
  };

  const json = buildBackup(tables, '2026-12-16T00:00:00.000Z');
  const parsed = JSON.parse(json);
  assert.equal(parsed.app, BACKUP_APP);
  assert.equal(parsed.savedAt, '2026-12-16T00:00:00.000Z');

  const restored = parseBackup(json);
  assert.equal(restored.savedAt, '2026-12-16T00:00:00.000Z');
  assert.deepEqual(restored.tables.tasks, [{ id: 't1', area: 'Wake up' }]);
  assert.deepEqual(restored.tables.tracker_entries, [{ id: 'e1' }]);
  assert.ok(Array.isArray(restored.tables.health_days), 'missing tables become empty arrays');
});

test('bad backups are rejected with readable errors', () => {
  assert.throws(() => parseBackup('nope'), /not valid JSON/);
  assert.throws(() => parseBackup('{"a":1}'), /not a Daily Tracker backup/);
});
