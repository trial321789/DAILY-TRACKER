#!/usr/bin/env node
/**
 * Build the web assets Capacitor serves.
 * ═══════════════════════════════════════════════════════════════════
 * The UI source is unbundled ES modules that import from src/{core,
 * data,domain}. Capacitor loads a static directory, so this script:
 *
 *   - bundles src/ui/app.js with esbuild (the SQLite plugin is a
 *     dynamic import, so it is included but only evaluated natively);
 *   - loads src/data/schema.sql as text;
 *   - copies the stylesheet and the demo fixture;
 *   - copies the PWA shell (manifest, icons, and the service worker
 *     with the app version injected as its cache name);
 *   - writes dist/index.html.
 *
 * Output: dist/  (git-ignored)
 *
 *   node tools/build-web.mjs
 *   npx cap sync android
 */

import { build } from 'esbuild';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// --flavor names the build (updater gate), --seed picks the first-launch
// data and --out the output folder. Defaults: personal, src/ui/seed.json, dist.
const args = process.argv.slice(2);
const option = (name, fallback = '') => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? String(args[index + 1] ?? fallback) : fallback;
};
const flavor = option('flavor', 'personal');
const DIST = path.resolve(ROOT, option('out', 'dist'));
const seedPath = path.resolve(ROOT, option('seed', 'src/ui/seed.json'));

// Clean only what this script writes: a stray locked entry in dist
// (e.g. a folder held by another process) must not break the build.
for (const entry of [
  'assets',
  'tests',
  'index.html',
  'manifest.webmanifest',
  'sw.js',
  'icon-192.png',
  'icon-512.png',
  'icon-180.png'
]) {
  await rm(path.join(DIST, entry), { recursive: true, force: true });
}
await mkdir(path.join(DIST, 'assets'), { recursive: true });

// The APK version is the single source of truth for the self-updater.
const gradle = await readFile(path.join(ROOT, 'android/app/build.gradle'), 'utf8');
const versionCode = Number((gradle.match(/versionCode\s+(\d+)/) || [])[1] || 0);
const versionName = (gradle.match(/versionName\s+"([^"]+)"/) || [])[1] || 'dev';

await build({
  entryPoints: [path.join(ROOT, 'src/ui/app.js')],
  bundle: true,
  format: 'esm',
  target: ['es2022'],
  outfile: path.join(DIST, 'assets/app.js'),
  loader: { '.sql': 'text' },
  define: {
    __APP_VERSION_CODE__: JSON.stringify(versionCode),
    __APP_VERSION_NAME__: JSON.stringify(versionName),
    __APP_FLAVOR__: JSON.stringify(flavor)
  },
  sourcemap: true,
  legalComments: 'none',
  logLevel: 'info'
});

await cp(path.join(ROOT, 'src/ui/tokens.css'), path.join(DIST, 'assets/tokens.css'));

// First-launch snapshot. The personal one may be absent (the app then
// starts empty); the sale copy passes its own starter seed.
try {
  await cp(seedPath, path.join(DIST, 'assets/seed.json'));
} catch (_) {
  // no seed bundled
}

// The fixture is only used when no backend and no SQLite data exist
// (a browser preview); keep the same relative path app.js expects.
await mkdir(path.join(DIST, 'tests/fixtures'), { recursive: true });
await cp(
  path.join(ROOT, 'tests/fixtures/export-sample.json'),
  path.join(DIST, 'tests/fixtures/export-sample.json')
);

const shell = await readFile(path.join(ROOT, 'src/ui/index.html'), 'utf8');
const html = shell
  .replace('./tokens.css', './assets/tokens.css')
  .replace('./app.js', './assets/app.js');

await writeFile(path.join(DIST, 'index.html'), html, 'utf8');

// PWA shell: manifest, icons and the service worker. The worker's cache
// name carries the app version so a release never serves stale assets.
for (const file of ['manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-180.png']) {
  await cp(path.join(ROOT, 'src/ui', file), path.join(DIST, file));
}
const sw = await readFile(path.join(ROOT, 'src/ui/sw.js'), 'utf8');
await writeFile(path.join(DIST, 'sw.js'), sw.replaceAll('__APP_VERSION__', versionName), 'utf8');

console.log(`Built ${path.relative(ROOT, DIST)}/ for Capacitor (${flavor})`);
