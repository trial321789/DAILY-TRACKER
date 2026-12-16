/**
 * Saving generated files.
 * ═══════════════════════════════════════════════════════════════════
 * Native: the Files plugin writes into the public Downloads folder.
 * Browser preview: a normal download link.
 */

function isNative() {
  return Boolean(
    globalThis.Capacitor &&
    typeof globalThis.Capacitor.isNativePlatform === 'function' &&
    globalThis.Capacitor.isNativePlatform()
  );
}

export async function saveTextFile(name, content, mime = 'text/csv') {
  if (!isNative()) {
    const blob = new Blob([content], { type: `${mime};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    return { path: name };
  }

  const { registerPlugin } = await import('@capacitor/core');
  const Files = registerPlugin('Files');
  return Files.saveText({ name, content, mime });
}
