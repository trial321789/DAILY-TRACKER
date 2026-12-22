#!/usr/bin/env node
/**
 * LifeOS performance baseline (Phase 0)
 * ═══════════════════════════════════════════════════════════════════
 * Measures the *static* shape of the current app so later phases can be
 * compared against a number instead of a feeling.
 *
 * What it measures
 * ----------------
 *   - transfer size (raw + gzip) of the files the browser/WebView loads
 *   - parse cost of the inline script and of the Apps Script backend
 *   - counts of known hotspots (new Date, innerHTML, storage, fetch)
 *   - throughput of the new src/core/datetime.js helpers
 *
 * It does NOT measure real Apps Script latency: that requires a
 * deployment and a live network. Record those manually in
 * docs/PERFORMANCE-BASELINE.md §5 when you take a measurement on a
 * device, because they dominate the user-visible experience.
 *
 * Usage:
 *   node tools/perf-baseline.mjs
 *   node tools/perf-baseline.mjs --json
 */

import { readFileSync, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { performance } from 'node:perf_hooks';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');

const FILES = ['legacy/index.html', 'legacy/Code.js', 'legacy/appsscript.json', 'legacy/.claspignore'];

function read(name) {
  const full = path.join(ROOT, name);
  return existsSync(full) ? readFileSync(full, 'utf8') : '';
}

function count(source, re) {
  return [...source.matchAll(re)].length;
}

function kb(bytes) {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function measureFile(name) {
  const full = path.join(ROOT, name);
  const raw = readFileSync(full);
  return {
    name,
    bytes: raw.length,
    gzipBytes: gzipSync(raw, { level: 9 }).length,
    modified: statSync(full).mtime.toISOString()
  };
}

/** Pull the body of every inline (src-less) <script> element. */
function inlineScriptBodies(html) {
  const bodies = [];
  const re = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;
  for (const m of html.matchAll(re)) bodies.push(m[1]);
  return bodies.join('\n;\n');
}

/** Time how long it takes to compile a script body once. */
function compileCost(source, label) {
  // A Function body is compiled lazily, so touch nothing but construction.
  const t0 = performance.now();
  try {
    // eslint-disable-next-line no-new-func
    new Function(source);
  } catch (err) {
    return { label, ok: false, error: String(err && err.message) };
  }
  return { label, ok: true, ms: Number((performance.now() - t0).toFixed(2)) };
}

function structure(html, code) {
  return {
    inlineScripts: count(html, /<script(?![^>]*\bsrc=)/gi),
    inlineStyles: count(html, /<style/gi),
    externalScripts: count(html, /<script[^>]*\bsrc=/gi),
    newDateHtml: count(html, /new Date\s*\(/g),
    newDateCode: count(code, /new Date\s*\(/g),
    innerHtmlHtml: count(html, /\.innerHTML\s*=/g),
    apiPostCalls: count(html, /API\.post\s*\(/g),
    setTimeoutCalls: count(html, /setTimeout\s*\(/g),
    setIntervalCalls: count(html, /setInterval\s*\(/g),
    localStorageRefs: count(html, /localStorage\./g),
    sessionStorageRefs: count(html, /sessionStorage\./g),
    fetchCalls: count(html, /\bfetch\s*\(/g),
    serviceWorkerRefs: count(html, /serviceWorker/g),
    manifestRefs: count(html, /rel=["']manifest["']/gi),
    frontendFunctions: count(html, /(?:^|\n)\s{0,2}function\s+[A-Za-z_$][\w$]*\s*\(/g),
    backendFunctions: count(code, /^function\s+[A-Za-z_$][\w$]*\s*\(/gm)
  };
}

async function datetimeThroughput() {
  const mod = await import('../src/core/datetime.js');
  const samples = [];
  for (let day = 1; day <= 28; day++) {
    samples.push(`${String(day).padStart(2, '0')}-Oct-2026`);
    samples.push(`2026-10-${String(day).padStart(2, '0')}T09:15:00.000Z`);
  }

  const rounds = 2000;
  const t0 = performance.now();
  let checksum = 0;
  for (let i = 0; i < rounds; i++) {
    for (const s of samples) {
      const c = mod.parseDMY(s);
      if (c) checksum += c.d;
      mod.toDMY(c || { y: 2026, m0: 0, d: 1 });
      mod.addDays(c || { y: 2026, m0: 0, d: 1 }, i % 7);
    }
  }
  const ms = performance.now() - t0;
  const ops = rounds * samples.length * 3;
  return {
    ops,
    ms: Number(ms.toFixed(1)),
    opsPerSec: Math.round(ops / (ms / 1000)),
    checksum
  };
}

export async function collect() {
  const html = read('legacy/index.html');
  const code = read('legacy/Code.js');

  return {
    generatedAt: new Date().toISOString(),
    node: process.version,
    platform: `${process.platform} ${process.arch}`,
    files: FILES.filter((f) => existsSync(path.join(ROOT, f))).map(measureFile),
    structure: structure(html, code),
    compile: [
      compileCost(inlineScriptBodies(html), 'index.html JS'),
      compileCost(code, 'Code.js')
    ],
    datetime: await datetimeThroughput()
  };
}

function print(report) {
  console.log('LifeOS performance baseline');
  console.log('─'.repeat(64));
  console.log(`Generated : ${report.generatedAt}`);
  console.log(`Runtime   : Node ${report.node} (${report.platform})`);
  console.log('');

  console.log('Transfer size');
  let rawTotal = 0;
  let gzipTotal = 0;
  for (const f of report.files) {
    rawTotal += f.bytes;
    gzipTotal += f.gzipBytes;
    console.log(
      `  ${f.name.padEnd(16)} ${kb(f.bytes).padStart(10)}  gzip ${kb(f.gzipBytes).padStart(10)}`
    );
  }
  console.log(
    `  ${'TOTAL'.padEnd(16)} ${kb(rawTotal).padStart(10)}  gzip ${kb(gzipTotal).padStart(10)}`
  );
  console.log('');

  console.log('Structure');
  for (const [key, value] of Object.entries(report.structure)) {
    console.log(`  ${key.padEnd(20)} ${value}`);
  }
  console.log('');

  console.log('Parse cost (compile once, no execution)');
  for (const c of report.compile) {
    console.log(
      `  ${c.label.padEnd(16)} ${c.ok ? `${c.ms} ms` : `FAILED (${c.error})`}`
    );
  }
  console.log('');

  console.log('src/core/datetime.js throughput');
  console.log(
    `  ${report.datetime.ops} ops in ${report.datetime.ms} ms ` +
    `= ${report.datetime.opsPerSec.toLocaleString('en-US')} ops/sec`
  );
  console.log('');
  console.log('Note: Apps Script round-trip latency is not measured here.');
  console.log('Record real device numbers in docs/PERFORMANCE-BASELINE.md §5.');
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedDirectly) {
  const report = await collect();
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    print(report);
  }
}
