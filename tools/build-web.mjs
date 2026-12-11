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
const DIST = path.join(ROOT, 'dist');

await rm(DIST, { recursive: true, force: true });
await mkdir(path.join(DIST, 'assets'), { recursive: true });

await build({
  entryPoints: [path.join(ROOT, 'src/ui/app.js')],
  bundle: true,
  format: 'esm',
  target: ['es2022'],
  outfile: path.join(DIST, 'assets/app.js'),
  loader: { '.sql': 'text' },
  sourcemap: true,
  legalComments: 'none',
  logLevel: 'info'
});

await cp(path.join(ROOT, 'src/ui/tokens.css'), path.join(DIST, 'assets/tokens.css'));

// Personal first-launch snapshot (git-ignored data may be absent);
// the app simply starts empty without one.
try {
  await cp(path.join(ROOT, 'src/ui/seed.json'), path.join(DIST, 'assets/seed.json'));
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

console.log(`Built ${path.relative(ROOT, DIST)}/ for Capacitor`);
