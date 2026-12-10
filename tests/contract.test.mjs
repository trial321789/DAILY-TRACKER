import test from 'node:test';
import assert from 'node:assert/strict';

import { analyze, KNOWN_FRONTEND_ONLY } from '../tools/check-contract.mjs';

test('frontend and backend action contracts agree (no unknown drift)', () => {
  const report = analyze();
  assert.deepEqual(report.errors, [], report.errors.join('\n'));
});

test('the known dead action is still documented', () => {
  const report = analyze();
  // If this fails because the button/action was fixed, remove the entry
  // from KNOWN_FRONTEND_ONLY and update docs/API-CONTRACT.md.
  assert.ok('ensure-today-column' in KNOWN_FRONTEND_ONLY);
  assert.ok(report.frontend.includes('ensure-today-column'));
});

test('duplicated WORK_REPORT_OPTIONS keep the same items', () => {
  const report = analyze();
  assert.ok(report.backendOptions, 'WORK_REPORT_OPTIONS missing from Code.js');
  assert.ok(report.frontendOptions, 'WORK_REPORT_OPTIONS missing from index.html');
  assert.deepEqual(
    [...report.backendOptions].sort(),
    [...report.frontendOptions].sort()
  );
});

test('clasp deployment is restricted to the three deployable files', () => {
  const report = analyze();
  const claspErrors = report.errors.filter((e) => e.includes('.claspignore'));
  assert.deepEqual(claspErrors, []);
});
