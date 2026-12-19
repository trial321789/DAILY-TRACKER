import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const exists = (path) => existsSync(new URL(`../${path}`, import.meta.url));

test('the manifest is installable and its icons exist', () => {
  const manifest = JSON.parse(read('src/ui/manifest.webmanifest'));

  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  assert.ok(manifest.name);
  assert.ok(manifest.short_name);
  assert.match(manifest.theme_color, /^#[0-9a-f]{6}$/i);
  assert.match(manifest.background_color, /^#[0-9a-f]{6}$/i);

  assert.ok(manifest.icons.some((icon) => icon.sizes === '192x192'));
  assert.ok(manifest.icons.some((icon) => icon.sizes === '512x512'));
  assert.ok(manifest.icons.some((icon) => icon.sizes === '512x512' && icon.purpose === 'maskable'));

  for (const icon of manifest.icons) {
    const path = icon.src.replace('./', '');
    assert.ok(exists(`src/ui/${path}`), `${icon.src} exists`);
    // A real PNG, not an empty placeholder.
    assert.ok(readFileSync(new URL(`../src/ui/${path}`, import.meta.url)).length > 1000, icon.src);
  }
});

test('the page links the manifest and registers the service worker', () => {
  const html = read('src/ui/index.html');
  assert.match(html, /rel="manifest" href="\.\/manifest\.webmanifest"/);
  assert.match(html, /name="theme-color"/);
  assert.match(html, /rel="apple-touch-icon"/);

  const app = read('src/ui/app.js');
  assert.match(app, /serviceWorker\.register\('\.\/sw\.js'\)/);
  assert.match(app, /!isNativePlatform\(\)/, 'the native app must not register a worker');
});

test('the service worker precaches the shell and versions its cache', () => {
  const sw = read('src/ui/sw.js');

  assert.match(sw, /__APP_VERSION__/);
  for (const file of ['./index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png']) {
    assert.ok(sw.includes(file), `${file} is precached`);
  }
  assert.match(sw, /skipWaiting/);
  assert.match(sw, /caches\.delete/);
  assert.match(sw, /request\.mode === 'navigate'/);
});
