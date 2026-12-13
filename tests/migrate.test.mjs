import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { importBundle } from '../src/data/importers.js';
import { migrateBundle, civilInTimeZone } from '../src/data/migrate.js';
import { exportBundle } from '../src/data/export.js';
import { createDatabase } from '../src/data/sqlite.js';

const bundle = JSON.parse(
  readFileSync(new URL('./fixtures/export-sample.json', import.meta.url), 'utf8')
);

const NOW = '2026-12-10T12:00:00.000Z';

function imported() {
  return importBundle(bundle, { now: NOW });
}

function migrated() {
  return migrateBundle(bundle, { now: NOW });
}

test('import stats match the fixture', () => {
  const result = imported();
  assert.deepEqual(result.stats, {
    settings: 12,
    tasks: 5,
    tracker_entries: 10,
    day_abandons: 1,
    work_days: 2,
    foods: 3,
    food_entries: 2,
    nutrition_days: 2,
    health_days: 2,
    health_events: 2,
    note_items: 7,
    calendar_items: 2,
    countdowns: 2,
    aims: 2,
    aim_entries: 2,
    streak_overrides: 1,
    time_skips: 1
  });
});

test('unparseable rows are rejected with the original value', () => {
  const result = imported();
  assert.equal(result.rejects.length, 2);

  const workReject = result.rejects.find((r) => r.sheet === 'WORK PLAN VS ACTUAL');
  assert.equal(workReject.value, '31-Feb-2026');
  assert.equal(workReject.reason, 'unparseable date');

  const aimReject = result.rejects.find((r) => r.sheet === 'AIM_ENTRIES');
  assert.equal(aimReject.value, 'missing');
  assert.equal(aimReject.reason, 'unknown aim_id');
});

test('duplicate primary keys are merged (last row wins) like the SQL writer', () => {
  const mini = {
    sheets: {
      NUTRITION_SUMMARY: {
        headers: ['Date', 'Target', 'Food Consumed', 'Food Deficit', 'Workout Burn', 'Total Deficit', 'Status', 'Watch Burn'],
        rows: [
          ['01-Oct-2026', 2000, 100, 0, 0, 0, 'x', 0],
          ['01-Oct-2026', 2300, 900, 0, 0, 0, 'y', 0]
        ]
      },
      FOOD_CALORIES_DB: {
        headers: ['mealType', 'name', 'category', 'subCategory', '', 'calories', 'protein', 'defaultQty', 'isDefault'],
        rows: [
          ['Main', 'Rice', 'Main', '', '', 100, 2, 1, 1],
          ['Main', 'Rice', 'Main', '', '', 200, 3, 1, 0]
        ]
      }
    }
  };

  const { tables } = importBundle(mini, { now: NOW });
  assert.equal(tables.nutrition_days.length, 1);
  assert.equal(tables.nutrition_days[0].target, 2300);
  assert.equal(tables.foods.length, 1);
  assert.equal(tables.foods[0].calories, 200);
});

test('known data-quality issues surface as warnings', () => {
  const codes = new Map(imported().warnings.map((w) => [w.code, w.count]));
  assert.equal(codes.get('tracker-task-not-in-master'), 1); // archived task
  assert.equal(codes.get('health-target-mismatch'), 2);     // legacy 12/15 targets
});

test('tasks keep legacy slugs and archive state', () => {
  const tasks = imported().tables.tasks;
  const byArea = new Map(tasks.map((t) => [t.area, t]));

  assert.equal(byArea.get('Wake up').id, 'wake-up');
  assert.equal(byArea.get('Deep work').burn_calories, 120);
  assert.equal(byArea.get('Old task').archived, 1);
  assert.equal(byArea.get('Old task').head, 'Old');
});

test('tracker is un-transposed with ISO dates and per-task extras', () => {
  const entries = imported().tables.tracker_entries;
  const wake = entries.find((e) => e.task_id === 'wake-up' && e.date === '2026-12-09');

  assert.equal(wake.status, 'NO');
  assert.equal(wake.reason, 'woke late');
  assert.equal(wake.planned_time, '05:30 – 06:00');

  // A date column with only PLAN data is preserved even when STATUS is blank.
  const bathPlanOnly = entries.find(
    (e) => e.task_id === 'bath' && e.date === '2026-12-08'
  );
  assert.equal(bathPlanOnly.status, '');
  assert.equal(bathPlanOnly.planned_time, '06:00 – 06:15');
});

test('abandoned-day reason is lifted out of the tracker summary block', () => {
  const abandons = imported().tables.day_abandons;
  assert.deepEqual(abandons, [{ date: '2026-12-09', reason: 'Sick day', at: NOW }]);
});

test('work plan accepts 2-digit years and preserves occurrence text', () => {
  const rows = imported().tables.work_days;
  assert.equal(rows.length, 2);
  assert.equal(rows[0].date, '2026-10-01');
  assert.equal(rows[0].planned_occurrence, '2');
  assert.equal(rows[1].date, '2026-10-02');
  assert.equal(rows[1].skipped, 1);
});

test('calendar dates lose the legacy apostrophe and times are canonical', () => {
  const items = imported().tables.calendar_items;
  const birthday = items.find((i) => i.id === 'cal_1');
  const reminder = items.find((i) => i.id === 'cal_2');

  assert.equal(birthday.date, '2026-10-01');
  assert.equal(birthday.time, '09:00');
  assert.equal(birthday.month, 10);
  assert.equal(birthday.day, 1);
  assert.equal(birthday.last_year, 2025);

  assert.equal(reminder.time, '18:30');
  assert.equal(reminder.month, null);
  assert.equal(reminder.day, null);
});

test('aims link to countdowns by title exactly once', () => {
  const aims = imported().tables.aims;
  assert.equal(aims.find((a) => a.id === 'a1').countdown_id, 'c1');
  assert.equal(aims.find((a) => a.id === 'a2').countdown_id, null);
});

test('notes decode the legacy status prefixes', () => {
  const notes = imported().tables.note_items;
  const positive = notes.filter((n) => n.category === 'positive');

  assert.deepEqual(
    positive.map((n) => [n.text, n.status]),
    [
      ['Morning walk', 'done'],
      ['Evening walk', 'pending'],
      ['Skipped sugar', 'ignored'],
      ['Neutral thought', '']
    ]
  );
  assert.equal(notes.filter((n) => n.category === 'office').length, 1);
});

test('written database passes validation and reports parity', () => {
  const result = migrated();
  const { validation, parity } = result;

  assert.equal(validation.ok, true);
  assert.equal(validation.nutritionDriftDays, 1);
  assert.equal(validation.counts.tracker_entries, 10);

  assert.equal(parity.daysWithData, 3);
  assert.deepEqual(parity.totals, { yes: 6, no: 2, partial: 1, total: 9, pct: 67 });
  assert.equal(parity.streak.windowEnd, '2026-12-10');
  assert.equal(parity.streak.current, 1);
  assert.equal(parity.streak.longest, 1);
  assert.equal(parity.notes.done, 3);

  result.db.close();
});

test('SQLite -> legacy export -> import round-trips losslessly', () => {
  const first = importBundle(bundle, { now: NOW });
  const migrated = migrateBundle(bundle, { now: NOW });

  const exported = exportBundle(migrated.db);
  const second = importBundle(exported, { now: NOW });

  // SQLite does not preserve row order, so compare as sorted sets.
  const normalize = (rows) =>
    rows
      .map((r) => JSON.stringify(Object.keys(r).sort().reduce((o, k) => ((o[k] = r[k]), o), {})))
      .sort();

  for (const table of Object.keys(first.tables)) {
    assert.deepEqual(normalize(second.tables[table]), normalize(first.tables[table]), table);
  }
  assert.equal(second.rejects.length, 0);

  migrated.db.close();
});

test('migration is idempotent', () => {
  const db = createDatabase();
  const first = migrateBundle(bundle, { now: NOW, db });
  const second = migrateBundle(bundle, { now: NOW, db });

  assert.deepEqual(first.validation.counts, second.validation.counts);
  assert.deepEqual(first.parity.totals, second.parity.totals);
  db.close();
});

test('streak window is anchored on the export day in the sheet timezone', () => {
  // The old dashboard counted 30 days ending "today", not ending on the
  // newest row. A migration run after the export must reproduce that.
  assert.deepEqual(civilInTimeZone('2026-12-10T05:30:00.000Z', 'Asia/Kolkata'), {
    y: 2026, m0: 11, d: 10
  });
  assert.deepEqual(civilInTimeZone('2026-12-10T20:00:00.000Z', 'Asia/Kolkata'), {
    y: 2026, m0: 11, d: 11
  });
  assert.equal(civilInTimeZone('not-a-date', 'Asia/Kolkata'), null);

  const later = structuredClone(bundle);
  later.meta.exportedAt = '2026-12-20T05:30:00.000Z';

  const result = migrateBundle(later, { now: NOW });
  assert.equal(result.parity.streak.windowEnd, '2026-12-20');
  assert.equal(result.parity.streak.current, 0);
  assert.equal(result.parity.streak.longest, 1);
  result.db.close();
});

test('CLI runs end to end in dry-run mode', () => {
  const cli = new URL('../tools/migrate.mjs', import.meta.url);
  const fixture = new URL('./fixtures/export-sample.json', import.meta.url);

  const output = execFileSync(
    process.execPath,
    [fileURLToPath(cli), '--export', fileURLToPath(fixture), '--dry-run'],
    { encoding: 'utf8' }
  );

  assert.match(output, /LifeOS migration/);
  assert.match(output, /Rejects: 2/);
  assert.match(output, /RESULT: PASS/);
});
