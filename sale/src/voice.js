/**
 * Voice input.
 * ═══════════════════════════════════════════════════════════════════
 * Native only: the Android speech recognizer (English or Tamil) is
 * wrapped by the Voice plugin. The transcript is then parsed by
 * src/domain/voice-input.js.
 */

function isNative() {
  return Boolean(
    globalThis.Capacitor &&
    typeof globalThis.Capacitor.isNativePlatform === 'function' &&
    globalThis.Capacitor.isNativePlatform()
  );
}

/**
 * Listen once and resolve with the transcript.
 * @param {{ language?: 'en-IN'|'ta-IN' }} options
 * @returns {Promise<{ text?: string, skipped?: string }>}
 */
export async function startVoiceInput({ language = 'en-IN' } = {}) {
  if (!isNative()) return { skipped: 'not-native' };

  const { registerPlugin } = await import('@capacitor/core');
  const Voice = registerPlugin('Voice');
  const result = await Voice.listen({ language });
  return { text: String((result && result.text) || '') };
}
