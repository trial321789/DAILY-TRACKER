import test from 'node:test';
import assert from 'node:assert/strict';

import {
  APP_VERSION,
  isNewer,
  checkForUpdate,
  runUpdateCheck
} from '../src/updater.js';

test('version comparison only accepts a newer code', () => {
  assert.equal(isNewer({ versionCode: 3 }, { code: 2 }), true);
  assert.equal(isNewer({ versionCode: 2 }, { code: 2 }), false);
  assert.equal(isNewer({ versionCode: 1 }, { code: 2 }), false);
  assert.equal(isNewer(null, { code: 2 }), false);
  assert.equal(isNewer({ versionCode: 1 }), true, 'local dev version is 0');
});

test('manifest check reports an update', async () => {
  const fetchImpl = async () => ({
    ok: true,
    json: async () => ({
      versionCode: APP_VERSION.code + 1,
      versionName: '9.9',
      apkUrl: 'https://example.test/app.apk'
    })
  });

  const { update, remote } = await checkForUpdate({ fetchImpl });
  assert.equal(update, true);
  assert.equal(remote.versionName, '9.9');
});

test('manifest check reports up to date', async () => {
  const fetchImpl = async () => ({
    ok: true,
    json: async () => ({ versionCode: APP_VERSION.code, versionName: APP_VERSION.name })
  });

  const result = await checkForUpdate({ fetchImpl });
  assert.equal(result.update, false);
});

test('manifest errors are readable', async () => {
  const fetchImpl = async () => ({ ok: false, status: 404 });
  await assert.rejects(() => checkForUpdate({ fetchImpl }), /404/);
});

test('update run is a no-op outside the native app', async () => {
  assert.deepEqual(await runUpdateCheck(), { skipped: 'not-native' });
});
