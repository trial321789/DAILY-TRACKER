import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildBackup,
  parseBackup,
  encryptBackup,
  decryptBackup,
  isEncryptedBackup,
  BACKUP_APP
} from '../src/backup.js';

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

test('an encrypted backup round-trips with the right password', async () => {
  const tables = { tasks: [{ id: 't1', area: 'Wake up' }], settings: [] };
  const plain = buildBackup(tables, '2026-12-16T00:00:00.000Z');

  const envelope = await encryptBackup(plain, 'my secret pass');
  assert.equal(isEncryptedBackup(envelope), true);
  assert.equal(isEncryptedBackup(plain), false);

  const parsedEnvelope = JSON.parse(envelope);
  assert.equal(parsedEnvelope.encrypted, true);
  assert.equal(parsedEnvelope.algorithm, 'AES-GCM');
  assert.ok(!envelope.includes('Wake up'), 'the content is not readable');

  const decrypted = await decryptBackup(envelope, 'my secret pass');
  const restored = parseBackup(decrypted);
  assert.deepEqual(restored.tables.tasks, [{ id: 't1', area: 'Wake up' }]);
});

test('the wrong password is rejected', async () => {
  const envelope = await encryptBackup(buildBackup({ tasks: [] }), 'correct pass');
  await assert.rejects(() => decryptBackup(envelope, 'wrong pass'), /Wrong password/);
});

test('plain backups pass through decrypt unchanged', async () => {
  const plain = buildBackup({ tasks: [] });
  assert.equal(await decryptBackup(plain, ''), plain);
});

test('short passwords are rejected', async () => {
  await assert.rejects(() => encryptBackup('{}', 'abc'), /at least 4 characters/);
});
