/**
 * APK self-update.
 * ═══════════════════════════════════════════════════════════════════
 * Every launch compares the app version with the published
 * `version.json`. When a newer version exists the UI shows a small
 * popup; the download only starts when the user taps Update.
 *
 * The native `Updater` plugin downloads the APK and then opens the
 * system installer (the user confirms; Android does not allow a
 * silent install).
 *
 * The version comes from android/app/build.gradle at build time
 * (esbuild `define` in tools/build-web.mjs), so there is one source of
 * truth for the APK version.
 */

const REPOSITORY = 'https://raw.githubusercontent.com/trial321789/DAILY-TRACKER/main';

/** 'personal' or 'sale' - injected by tools/build-web.mjs. */
export const APP_FLAVOR =
  typeof __APP_FLAVOR__ === 'string' ? __APP_FLAVOR__ : 'personal';

// Each app reads its own manifest: they install different APKs.
// Some WiFi/ISP DNS setups stall or block raw.githubusercontent.com
// (mobile data works, WiFi does not), so mirrors are tried in order.
const FLAVOR_PATH = APP_FLAVOR === 'sale' ? 'sale' : 'personal';
export const MANIFEST_URLS = [
  `${REPOSITORY}/${FLAVOR_PATH}/version.json`,
  `https://cdn.jsdelivr.net/gh/trial321789/DAILY-TRACKER@main/${FLAVOR_PATH}/version.json`,
  `https://github.com/trial321789/DAILY-TRACKER/raw/refs/heads/main/${FLAVOR_PATH}/version.json`
];
const MANIFEST_TIMEOUT_MS = 10000;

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
export async function checkForUpdate({ fetchImpl = fetch, manifestUrl } = {}) {
  const urls = manifestUrl ? [manifestUrl] : MANIFEST_URLS;
  let lastError = null;

  for (const url of urls) {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), MANIFEST_TIMEOUT_MS) : null;
    try {
      const response = await fetchImpl(url, {
        cache: 'no-store',
        signal: controller ? controller.signal : undefined
      });
      if (!response.ok) throw new Error(`Update check failed (${response.status})`);
      const remote = await response.json();
      return { update: isNewer(remote), remote };
    } catch (error) {
      lastError = error;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  throw lastError || new Error('Update check failed');
}

/**
 * Launch-time entry point. Calls `onStatus({ ok, message })` so the UI
 * can show feedback and `onUpdateAvailable(remote)` when there is a
 * newer version (the UI then opens the popup). Nothing is downloaded
 * here.
 */
export async function runUpdateCheck({
  onStatus,
  onUpdateAvailable,
  fetchImpl = fetch,
  manifestUrl
} = {}) {
  if (!isNative()) return { skipped: 'not-native' };

  const report = (ok, message) => {
    try {
      onStatus && onStatus({ ok, message });
    } catch (_) {
      // status rendering must never break the check
    }
  };

  // The sale copy updates from the same GitHub releases as the personal
  // app, but from its own manifest and APK asset.

  try {
    const { update, remote } = await checkForUpdate({ fetchImpl, manifestUrl });
    if (!update) {
      report(true, `up to date (v${APP_VERSION.name})`);
      return { upToDate: true, remote };
    }

    report(true, `v${remote.versionName} available`);
    try {
      onUpdateAvailable && onUpdateAvailable(remote);
    } catch (_) {
      // the popup must never break the check
    }
    return { available: true, remote };
  } catch (error) {
    report(false, String((error && error.message) || error));
    return { error };
  }
}

/** Download the newer APK and hand it to the system installer. */
export async function downloadAndInstallUpdate(remote, { onStatus, onProgress } = {}) {
  if (!isNative()) return { skipped: 'not-native' };
  if (!remote || !remote.apkUrl) return { error: new Error('No update download found') };

  const report = (ok, message) => {
    try {
      onStatus && onStatus({ ok, message });
    } catch (_) {
      // status rendering must never break the install
    }
  };

  let listener = null;
  try {
    report(true, `downloading v${remote.versionName}…`);
    const { registerPlugin } = await import('@capacitor/core');
    const Updater = registerPlugin('Updater');

    if (onProgress && typeof Updater.addListener === 'function') {
      listener = await Updater.addListener('downloadProgress', (data) => {
        try {
          onProgress(data);
        } catch (_) {
          // progress rendering must never break the download
        }
      });
    }

    await Updater.downloadAndInstall({ url: remote.apkUrl });
    report(true, `v${remote.versionName} ready to install`);
    return { updating: true, remote };
  } catch (error) {
    report(false, String((error && error.message) || error));
    return { error };
  } finally {
    if (listener) {
      try {
        await listener.remove();
      } catch (_) {
        // listener already gone
      }
    }
  }
}
