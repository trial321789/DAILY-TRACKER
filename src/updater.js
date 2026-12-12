/**
 * APK self-update.
 * ═══════════════════════════════════════════════════════════════════
 * The app is not on a store, so every launch compares its own version
 * with `version.json` on GitHub. A newer version is downloaded by the
 * native `Updater` plugin, which then opens the system installer (the
 * user confirms; Android does not allow a silent install).
 *
 * The version comes from android/app/build.gradle at build time
 * (esbuild `define` in tools/build-web.mjs), so there is one source of
 * truth for the APK version.
 */

const MANIFEST_URL =
  'https://raw.githubusercontent.com/trial321789/DAILY-TRACKER/main/version.json';

export const APP_VERSION = {
  code: typeof __APP_VERSION_CODE__ === 'number' ? __APP_VERSION_CODE__ : 0,
  name: typeof __APP_VERSION_NAME__ === 'string' ? __APP_VERSION_NAME__ : 'dev'
};

/** Strictly newer remote version? */
export function isNewer(remote, local = APP_VERSION) {
  return Number((remote && remote.versionCode) || 0) > Number((local && local.code) || 0);
}

function isNative() {
  return Boolean(
    globalThis.Capacitor &&
    typeof globalThis.Capacitor.isNativePlatform === 'function' &&
    globalThis.Capacitor.isNativePlatform()
  );
}

/** Read the published manifest. Throws with a readable message. */
export async function checkForUpdate({ fetchImpl = fetch, manifestUrl = MANIFEST_URL } = {}) {
  const response = await fetchImpl(manifestUrl, { cache: 'no-store' });
  if (!response.ok) throw new Error(`Update check failed (${response.status})`);
  const remote = await response.json();
  return { update: isNewer(remote), remote };
}

/**
 * Launch-time entry point. Calls `onStatus({ ok, message })` so the UI
 * can show YES/NO feedback, and resolves when the check is over.
 */
export async function runUpdateCheck({ onStatus } = {}) {
  if (!isNative()) return { skipped: 'not-native' };

  const report = (ok, message) => {
    try {
      onStatus && onStatus({ ok, message });
    } catch (_) {
      // status rendering must never break the check
    }
  };

  try {
    const { update, remote } = await checkForUpdate();
    if (!update) {
      report(true, `up to date (v${APP_VERSION.name})`);
      return { upToDate: true, remote };
    }

    report(true, `downloading v${remote.versionName}…`);
    const { registerPlugin } = await import('@capacitor/core');
    const Updater = registerPlugin('Updater');
    await Updater.downloadAndInstall({ url: remote.apkUrl });

    report(true, `v${remote.versionName} ready to install`);
    return { updating: true, remote };
  } catch (error) {
    report(false, String((error && error.message) || error));
    return { error };
  }
}
