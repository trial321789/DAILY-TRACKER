import test from 'node:test';
import assert from 'node:assert/strict';

import {
  APP_VERSION,
  isNewer,
  checkForUpdate,
  runUpdateCheck,
  downloadAndInstallUpdate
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

test('manifest check falls through mirrors when the first host fails', async () => {
  const seen = [];
  const fetchImpl = async (url) => {
    seen.push(url);
    if (seen.length === 1) throw new Error('blocked on this WiFi');
    return {
      ok: true,
      json: async () => ({ versionCode: APP_VERSION.code + 1, versionName: '9.9' })
    };
  };

  const { update, remote } = await checkForUpdate({ fetchImpl });
  assert.equal(update, true);
  assert.equal(remote.versionName, '9.9');
  assert.equal(seen.length, 2);
  assert.match(seen[1], /cdn\.jsdelivr\.net/);
});

test('manifest errors are readable', async () => {
  const fetchImpl = async () => ({ ok: false, status: 404 });
  await assert.rejects(() => checkForUpdate({ fetchImpl }), /404/);
});

test('update run is a no-op outside the native app', async () => {
  assert.deepEqual(await runUpdateCheck(), { skipped: 'not-native' });
  assert.deepEqual(await downloadAndInstallUpdate({ apkUrl: 'https://example.test/app.apk' }), {
    skipped: 'not-native'
  });
});

test('a newer version opens the popup instead of downloading', async () => {
  globalThis.Capacitor = { isNativePlatform: () => true };
  try {
    const fetchImpl = async () => ({
      ok: true,
      json: async () => ({
        versionCode: APP_VERSION.code + 1,
        versionName: '9.9',
        apkUrl: 'https://example.test/app.apk'
      })
    });

    const shown = [];
    const statuses = [];
    const result = await runUpdateCheck({
      fetchImpl,
      onStatus: (status) => statuses.push(status),
      onUpdateAvailable: (remote) => shown.push(remote)
    });

    assert.equal(result.available, true);
    assert.equal(shown.length, 1);
    assert.equal(shown[0].versionName, '9.9');
    assert.ok(statuses.some((status) => /9\.9 available/.test(status.message)));
  } finally {
    delete globalThis.Capacitor;
  }
});

test('the popup stays closed when the app is up to date', async () => {
  globalThis.Capacitor = { isNativePlatform: () => true };
  try {
    const fetchImpl = async () => ({
      ok: true,
      json: async () => ({ versionCode: APP_VERSION.code, versionName: APP_VERSION.name })
    });

    let shown = 0;
    const result = await runUpdateCheck({
      fetchImpl,
      onUpdateAvailable: () => shown++
    });

    assert.equal(result.upToDate, true);
    assert.equal(shown, 0);
  } finally {
    delete globalThis.Capacitor;
  }
});
