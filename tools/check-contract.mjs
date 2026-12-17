#!/usr/bin/env node
/**
 * LifeOS contract checker (Phase 0)
 * ═══════════════════════════════════════════════════════════════════
 * The app has two halves that must agree:
 *   - index.html   calls actions via  API.post('<action>', ...)
 *   - Code.js      routes actions in      switch (action) { case '<action>': }
 *
 * This script statically compares them and checks a few deployment
 * invariants. It needs no network, no auth and no dependencies.
 *
 * Usage:
 *   node tools/check-contract.mjs
 *
 * Exit code 1 when a real contract error is found.
 */

import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, '..');

const FRONTEND_FILE = 'legacy/index.html';
const BACKEND_FILE = 'legacy/Code.js';
const CLASP_IGNORE_FILE = 'legacy/.claspignore';

/**
 * Actions that are allowed to exist on only one side. Keep this list
 * accurate and documented; the checker warns when a known gap is fixed
 * or removed so the docs can be updated.
 */
export const KNOWN_FRONTEND_ONLY = Object.freeze({
  'ensure-today-column':
    'index.html #ensureTodayBtn calls this, but doPost has no matching case. ' +
    'Known bug; fix or remove the button in Phase 1.'
});

export const KNOWN_BACKEND_ONLY = Object.freeze({
  'five-slot-backfill': 'Legacy alias for reminder-sync-all; kept for old clients.',
  'work-additional-add':
    'Server API retained, but the UI replaces the whole column via work-additional-update.'
});

/** Called indirectly (not as a string literal inside API.post). */
const INDIRECT_FRONTEND_CALLS = Object.freeze(['aim-entry-add', 'aim-entry-update']);

const ACTION_RE = /(?:API\.post\(\s*|case\s+)'([a-z][a-z0-9-]+)'/g;

function read(name) {
  const full = path.join(ROOT, name);
  return existsSync(full) ? readFileSync(full, 'utf8') : '';
}

function extractStringArray(source, name) {
  const re = new RegExp(`const\\s+${name}\\s*=\\s*\\[([\\s\\S]*?)\\];`);
  const m = source.match(re);
  if (!m) return null;
  return [...m[1].matchAll(/'([^']*)'/g)].map((x) => x[1]);
}

function sameSet(a, b) {
  if (a.length !== b.length) return false;
  const set = new Set(a);
  return b.every((x) => set.has(x));
}

export function analyze() {
  const html = read(FRONTEND_FILE);
  const code = read(BACKEND_FILE);
  const claspIgnore = read(CLASP_IGNORE_FILE);

  const errors = [];
  const warnings = [];
  const info = [];

  const backend = new Set();
  const frontend = new Set();

  for (const m of code.matchAll(ACTION_RE)) {
    if (m[0].startsWith('case')) backend.add(m[1]);
  }
  for (const m of html.matchAll(/API\.post\(\s*'([a-z][a-z0-9-]+)'/g)) {
    frontend.add(m[1]);
  }
  for (const action of INDIRECT_FRONTEND_CALLS) {
    if (html.includes(`'${action}'`)) frontend.add(action);
  }

  if (backend.size === 0) errors.push(`No actions found in ${BACKEND_FILE} (parser broke?).`);
  if (frontend.size === 0) errors.push(`No API.post actions found in ${FRONTEND_FILE} (parser broke?).`);

  const missingInBackend = [...frontend]
    .filter((a) => !backend.has(a) && !(a in KNOWN_FRONTEND_ONLY))
    .sort();

  for (const a of missingInBackend) {
    errors.push(`Frontend calls '${a}' but ${BACKEND_FILE} does not route it.`);
  }

  const fixedFrontendGaps = Object.keys(KNOWN_FRONTEND_ONLY)
    .filter((a) => !frontend.has(a))
    .sort();
  for (const a of fixedFrontendGaps) {
    warnings.push(
      `Known gap '${a}' is no longer called by the frontend. Update KNOWN_FRONTEND_ONLY and the docs.`
    );
  }

  const unusedBackend = [...backend]
    .filter((a) => !frontend.has(a) && !(a in KNOWN_BACKEND_ONLY))
    .sort();
  for (const a of unusedBackend) {
    warnings.push(`Backend action '${a}' is not called by the frontend.`);
  }

  const staleBackendOnly = Object.keys(KNOWN_BACKEND_ONLY)
    .filter((a) => !backend.has(a))
    .sort();
  for (const a of staleBackendOnly) {
    warnings.push(`Documented backend-only action '${a}' no longer exists. Update KNOWN_BACKEND_ONLY.`);
  }

  // Duplicated dropdown list must stay in sync.
  const backendOptions = extractStringArray(code, 'WORK_REPORT_OPTIONS');
  const frontendOptions = extractStringArray(html, 'WORK_REPORT_OPTIONS');
  if (!backendOptions || !frontendOptions) {
    errors.push('Could not find WORK_REPORT_OPTIONS in both files.');
  } else if (!sameSet(backendOptions, frontendOptions)) {
    errors.push('WORK_REPORT_OPTIONS differ between Code.js and index.html.');
  } else if (backendOptions.join('|') !== frontendOptions.join('|')) {
    warnings.push('WORK_REPORT_OPTIONS have the same items but a different order.');
  }

  // clasp safety: only the three deployable files may be pushed.
  if (!claspIgnore) {
    errors.push(`${CLASP_IGNORE_FILE} is missing; clasp push would upload tooling files.`);
  } else {
    for (const required of ['!Code.js', '!index.html', '!appsscript.json']) {
      if (!claspIgnore.includes(required)) {
        errors.push(`${CLASP_IGNORE_FILE} is missing the pattern ${required}.`);
      }
    }
  }

  // Informational deployment facts.
  try {
    const cfg = JSON.parse(read('legacy/appsscript.json'));
    info.push(`Spreadsheet timezone: ${cfg.timeZone || 'unset'}`);
    if (cfg.webapp && cfg.webapp.access === 'ANYONE_ANONYMOUS') {
      warnings.push('Apps Script web app is public/anonymous. Expected for the personal app, never for the product.');
    }
  } catch (_) {
    errors.push('appsscript.json is not valid JSON.');
  }

  const apiUrl = html.match(/const\s+API_URL\s*=\s*'([^']+)'/);
  if (!apiUrl) {
    warnings.push('API_URL not found in index.html.');
  } else if (!apiUrl[1].startsWith('https://script.google.com/')) {
    warnings.push('API_URL is not a Google Apps Script /exec URL.');
  } else {
    info.push('API_URL points at a script.google.com /exec deployment.');
  }

  return {
    root: ROOT,
    backend: [...backend].sort(),
    frontend: [...frontend].sort(),
    knownFrontendOnly: Object.keys(KNOWN_FRONTEND_ONLY),
    knownBackendOnly: Object.keys(KNOWN_BACKEND_ONLY),
    missingInBackend,
    unusedBackend,
    fixedFrontendGaps,
    staleBackendOnly,
    backendOptions,
    frontendOptions,
    errors,
    warnings,
    info
  };
}

function main() {
  const report = analyze();

  console.log('LifeOS contract check');
  console.log('─'.repeat(60));
  console.log(`Backend actions : ${report.backend.length}`);
  console.log(`Frontend actions: ${report.frontend.length}`);
  console.log(`Known gaps      : ${report.knownFrontendOnly.join(', ') || 'none'}`);
  console.log('');

  if (report.info.length) {
    console.log('Info');
    for (const line of report.info) console.log(`  • ${line}`);
    console.log('');
  }

  if (report.warnings.length) {
    console.log('Warnings');
    for (const line of report.warnings) console.log(`  ⚠  ${line}`);
    console.log('');
  }

  if (report.errors.length) {
    console.log('Errors');
    for (const line of report.errors) console.log(`  ❌ ${line}`);
    console.log('');
    console.log(`RESULT: FAIL (${report.errors.length} error(s), ${report.warnings.length} warning(s))`);
    process.exitCode = 1;
    return;
  }

  console.log(`RESULT: PASS (0 errors, ${report.warnings.length} warning(s))`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
