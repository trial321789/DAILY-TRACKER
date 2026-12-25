/**
 * Phone step counter (native only). The hardware counter keeps counting
 * while the app is closed; the plugin persists its baseline, so a read
 * reports every step since the previous read.
 */

function isNative() {
  return Boolean(
    globalThis.Capacitor &&
    typeof globalThis.Capacitor.isNativePlatform === 'function' &&
    globalThis.Capacitor.isNativePlatform()
  );
}

async function stepsPlugin() {
  const { registerPlugin } = await import('@capacitor/core');
  return registerPlugin('Steps');
}

export async function stepsAvailable() {
  if (!isNative()) return false;
  try {
    const Steps = await stepsPlugin();
    const result = await Steps.available();
    return Boolean(result && result.available);
  } catch (_) {
    return false;
  }
}

export async function startSteps() {
  if (!isNative()) return false;
  try {
    const Steps = await stepsPlugin();
    await Steps.start();
    return true;
  } catch (_) {
    return false;
  }
}

export async function readSteps() {
  if (!isNative()) return 0;
  try {
    const Steps = await stepsPlugin();
    const result = await Steps.read();
    return Math.max(0, Number(result && result.steps) || 0);
  } catch (_) {
    return 0;
  }
}

export async function resetSteps() {
  if (!isNative()) return;
  try {
    const Steps = await stepsPlugin();
    await Steps.reset();
  } catch (_) {
    // Nothing to reset on this device.
  }
}
