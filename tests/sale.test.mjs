import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { importBundle } from '../src/data/importers.js';

const bundle = JSON.parse(
  readFileSync(new URL('../sale/seed.json', import.meta.url), 'utf8')
);

test('the sale seed is a clean, common starter app', () => {
  const { tables } = importBundle(bundle, { now: '2026-12-22T12:00:00.000Z' });

  assert.ok(tables.tasks.length >= 10);
  const names = tables.tasks.map((task) => task.area);
  assert.ok(names.includes('Wake up'));
  assert.ok(names.includes('Deep work'));

  // No personal history, notes, reminders, countdowns or aims.
  assert.equal(tables.tracker_entries.length, 0);
  assert.equal(tables.note_items.length, 0);
  assert.equal(tables.calendar_items.length, 0);
  assert.equal(tables.countdowns.length, 0);
  assert.equal(tables.aims.length, 0);
  assert.equal(tables.time_skips.length, 0);

  // A usable food catalogue comes with it.
  assert.ok(tables.foods.length >= 5);
});

test('the sale config keeps ads and premium off for now', () => {
  const config = JSON.parse(
    readFileSync(new URL('../sale/sale.config.json', import.meta.url), 'utf8')
  );

  assert.equal(config.flavor, 'sale');
  assert.equal(config.appName, 'Daily Tracker');
  assert.notEqual(config.package, 'com.lifeos.tracker', 'both copies can be installed side by side');
  assert.equal(config.ads.enabled, false);
  assert.equal(config.premium.enabled, false);
});
