import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { migrateBundle } from '../src/data/migrate.js';
import { importBundle } from '../src/data/importers.js';
import { createRepository } from '../src/data/repository.js';
import { createMemoryRepository } from '../src/data/memory-repository.js';

/**
 * Both adapters must answer the shared read interface identically.
 * The demo adapter is what the UI preview runs on; if it drifts from the
 * SQLite repository, the preview lies about the product.
 */

const bundle = JSON.parse(
  readFileSync(new URL('./fixtures/export-sample.json', import.meta.url), 'utf8')
);
const NOW = '2026-12-10T12:00:00.000Z';

function adapters() {
  const migrated = migrateBundle(bundle, { now: NOW });
  const imported = importBundle(bundle, { now: NOW });
  return {
    sqlite: createRepository(migrated.db, { now: NOW }),
    demo: createMemoryRepository(imported.tables, { clock: () => NOW }),
    close: () => migrated.db.close()
  };
}

const DATES = ['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-10-01', '2026-10-02'];

test('read interface: the SQLite repository and the demo adapter agree', () => {
  const { sqlite, demo, close } = adapters();

  const compare = (label, fn) => {
    assert.deepEqual(fn(demo), fn(sqlite), label);
  };

  compare('tasks', (r) => r.tasks());
  compare('tasks archived', (r) => r.tasks({ archived: true }));
  compare('streakOverrides', (r) => r.streakOverrides());
  compare('streak 2026-12-10', (r) => r.streak('2026-12-10'));
  compare('aims', (r) => r.aims());
  compare('aim entries a1', (r) => r.aimEntries('a1'));
  compare('countdowns', (r) => r.countdowns());
  compare('calendarItems', (r) => r.calendarItems());
  compare('foods', (r) => r.foods());
  compare('workDays', (r) => r.workDays());

  for (const date of DATES) {
    compare(`entries ${date}`, (r) => r.entriesForDate(date));
    compare(`completion ${date}`, (r) => r.completion(date));
    compare(`byHead ${date}`, (r) => r.completionByHead(date));
    compare(`abandon ${date}`, (r) => r.abandon(date));
    compare(`health ${date}`, (r) => r.health(date));
    compare(`notes ${date}`, (r) => r.notes(date));
    compare(`notesProgress ${date}`, (r) => r.notesProgress(date));
    compare(`foodEntries ${date}`, (r) => r.foodEntries(date));
    compare(`nutrition ${date}`, (r) => r.nutrition(date));
    compare(`workDay ${date}`, (r) => r.workDay(date));
    compare(`timeSkips ${date}`, (r) => r.timeSkips(date));
  }

  assert.equal(sqlite.setting('nutrition.target_calories'), demo.setting('nutrition.target_calories'));
  assert.equal(sqlite.setting('health.water_target'), demo.setting('health.water_target'));

  close();
});
