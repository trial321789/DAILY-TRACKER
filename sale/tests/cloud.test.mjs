import test from 'node:test';
import assert from 'node:assert/strict';

import {
  findBackupFile,
  uploadBackup,
  downloadBackup,
  BACKUP_NAME
} from '../src/cloud.js';

function fakeFetch(handler) {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url, options });
    return handler(url, options);
  };
  return { fetchImpl, calls };
}

const okJson = (value) => ({
  ok: true,
  status: 200,
  json: async () => value
});
const okText = (value) => ({ ok: true, status: 200, text: async () => value });

test('backup lookup uses the hidden app data folder', async () => {
  const { fetchImpl, calls } = fakeFetch(() => okJson({ files: [{ id: 'f1', modifiedTime: 't' }] }));

  const file = await findBackupFile('tok', fetchImpl);
  assert.equal(file.id, 'f1');
  assert.match(calls[0].url, /spaces=appDataFolder/);
  assert.match(decodeURIComponent(calls[0].url), /daily-tracker-backup\.json/);
  assert.equal(calls[0].options.headers.Authorization, 'Bearer tok');
});

test('an existing backup is replaced in place', async () => {
  const { fetchImpl, calls } = fakeFetch((url, options) =>
    options.method === 'PATCH'
      ? { ok: true, status: 200 }
      : okJson({ files: [{ id: 'f1' }] })
  );

  const result = await uploadBackup('tok', '{"a":1}', fetchImpl);
  assert.deepEqual(result, { id: 'f1', updated: true });

  const patch = calls.find((call) => call.options.method === 'PATCH');
  assert.match(patch.url, /\/f1\?uploadType=media/);
  assert.equal(patch.options.body, '{"a":1}');
});

test('the first backup is created with multipart metadata', async () => {
  const { fetchImpl, calls } = fakeFetch((url, options) =>
    options.method === 'POST' ? okJson({ id: 'new' }) : okJson({ files: [] })
  );

  const result = await uploadBackup('tok', '{"a":1}', fetchImpl);
  assert.deepEqual(result, { id: 'new', updated: false });

  const post = calls.find((call) => call.options.method === 'POST');
  assert.match(post.url, /uploadType=multipart/);
  assert.match(post.options.body, /appDataFolder/);
  assert.match(post.options.body, /\{"a":1\}/);
});

test('download returns the cloud backup text', async () => {
  const { fetchImpl } = fakeFetch((url) =>
    url.includes('alt=media')
      ? okText('{"tables":{}}')
      : okJson({ files: [{ id: 'f1', modifiedTime: '2026-12-16' }] })
  );

  const result = await downloadBackup('tok', fetchImpl);
  assert.equal(result.text, '{"tables":{}}');
  assert.equal(result.modifiedTime, '2026-12-16');
});

test('no cloud backup returns null', async () => {
  const { fetchImpl } = fakeFetch(() => okJson({ files: [] }));
  assert.equal(await downloadBackup('tok', fetchImpl), null);
});

test('API errors surface with the status', async () => {
  const { fetchImpl } = fakeFetch(() => ({ ok: false, status: 401, json: async () => ({}) }));
  await assert.rejects(() => findBackupFile('tok', fetchImpl), /401/);
});
