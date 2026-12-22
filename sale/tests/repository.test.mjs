import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { migrateBundle } from '../src/data/migrate.js';
import { createRepository } from '../src/data/repository.js';

const bundle = JSON.parse(
  readFileSync(new URL('./fixtures/export-sample.json', import.meta.url), 'utf8')
);
const NOW = '2026-12-10T12:00:00.000Z';

/** Fresh migrated database + repository for each test. */
function setup() {
  const migrated = migrateBundle(bundle, { now: NOW });
  const repo = createRepository(migrated.db, { now: NOW });
  return { repo, db: migrated.db, close: () => migrated.db.close() };
}

/* ── settings ───────────────────────────────────────────────────── */

test('settings are seeded and writable', () => {
  const { repo, close } = setup();

  assert.equal(repo.setting('nutrition.target_calories'), '2300');
  assert.equal(repo.settingNumber('health.water_target'), 27);
  assert.equal(repo.setting('missing', 'fallback'), 'fallback');

  repo.setSetting('theme', 'dark');
  assert.equal(repo.setting('theme'), 'dark');
  assert.equal(repo.settings().theme, 'dark');

  close();
});

/* ── tasks + tracker ───────────────────────────────────────────── */

test('tasks split active from archived', () => {
  const { repo, close } = setup();

  const active = repo.tasks().map((t) => t.area);
  const archived = repo.tasks({ archived: true }).map((t) => t.area);

  assert.deepEqual(active, ['Wake up', 'Bath', 'Deep work', 'Walk']);
  assert.deepEqual(archived, ['Old task']);
  assert.equal(repo.task('wake-up').burn_calories, 20);

  repo.setArchived('walk', true);
  assert.equal(repo.task('walk').archived, 1);

  close();
});

test('a day joins entries with task metadata and computes completion', () => {
  const { repo, close } = setup();

  const entries = repo.entriesForDate('2026-12-09');
  assert.deepEqual(entries.map((e) => e.area), ['Wake up', 'Bath', 'Deep work']);
  assert.equal(entries[0].head, 'Morning');
  assert.equal(entries[0].task_planned_time, '05:30 – 06:00');

  assert.deepEqual(repo.completion('2026-12-09'), {
    yes: 2, no: 1, partial: 0, total: 3, pct: 67
  });

  const byHead = repo.completionByHead('2026-12-09');
  assert.equal(byHead.Morning.yes, 1);
  assert.equal(byHead.Work.pct, 100);

  close();
});

test('saving an entry upserts, normalizes the status and deletes when blank', () => {
  const { repo, close } = setup();
  const date = '2026-12-11';

  repo.saveEntry(date, 'wake-up', { status: 'yes', reason: 'early' });
  let entry = repo.entry(date, 'wake-up');
  assert.equal(entry.status, 'YES');
  assert.equal(entry.reason, 'early');
  assert.equal(entry.id, 'tr_wake-up_2026-12-11');

  repo.saveEntry(date, 'wake-up', { status: 'PARTIAL' });
  entry = repo.entry(date, 'wake-up');
  assert.equal(entry.status, 'PARTIAL');
  assert.equal(entry.reason, 'early', 'unspecified fields are preserved');

  repo.saveEntry(date, 'wake-up', { status: '', reason: '' });
  assert.equal(repo.entry(date, 'wake-up'), null);

  close();
});

test('abandoning a day records the reason and marks every active task NO', () => {
  const { repo, close } = setup();
  const date = '2026-12-11';

  repo.abandonDay(date, 'Travel', { health: { water: 6, break_count: 8 } });

  assert.equal(repo.abandon(date).reason, 'Travel');
  assert.deepEqual(
    repo.entriesForDate(date).map((e) => [e.area, e.status]),
    [['Wake up', 'NO'], ['Bath', 'NO'], ['Deep work', 'NO'], ['Walk', 'NO']]
  );
  assert.equal(repo.health(date).water, 6);
  assert.equal(repo.health(date).water_target, 27, 'product target is the default');

  repo.clearAbandon(date);
  assert.equal(repo.abandon(date), null);

  close();
});

/* ── health ─────────────────────────────────────────────────────── */

test('health merges stored values with product defaults', () => {
  const { repo, close } = setup();

  const stored = repo.health('2026-12-09');
  assert.equal(stored.water, 12);
  assert.equal(stored.water_target, 12, 'historical target is preserved');

  const empty = repo.health('2026-12-11');
  assert.equal(empty.water, 0);
  assert.equal(empty.water_target, 27);
  assert.equal(empty.break_target, 9);

  repo.saveHealth('2026-12-11', { water: 4, steps: 1200 });
  const saved = repo.health('2026-12-11');
  assert.equal(saved.water, 4);
  assert.equal(saved.steps, 1200);
  assert.equal(saved.break_target, 9);
  assert.equal(saved.saved_at, NOW);

  close();
});

/* ── notes ──────────────────────────────────────────────────────── */

test('notes are grouped by category and replaced per category', () => {
  const { repo, close } = setup();
  const date = '2026-12-10';

  const notes = repo.notes(date);
  assert.deepEqual(Object.keys(notes), ['positive', 'improve', 'common', 'learned', 'office']);
  assert.equal(notes.positive.length, 4);
  assert.equal(notes.positive[0].status, 'done');

  repo.saveNotes(date, 'positive', [
    { text: 'first', status: 'done' },
    { text: '   ', status: 'done' },
    { text: 'second', status: 'ignored' },
    { text: 'third', status: 'bogus' }
  ]);

  const replaced = repo.notes(date).positive;
  assert.deepEqual(replaced.map((n) => [n.position, n.text, n.status]), [
    [0, 'first', 'done'],
    [1, 'second', 'ignored'],
    [2, 'third', '']
  ]);
  assert.equal(repo.notesCell(date, 'positive'), '✓ first\n⊘ second\nthird');

  const progress = repo.notesProgress(date).positive;
  // ignored items and neutral ones: ignored is excluded, neutral counts
  assert.deepEqual(progress, { total: 2, done: 1, pct: 50 });

  assert.throws(() => repo.saveNotes(date, 'nope', []), /Unknown note category/);

  close();
});

/* ── food + nutrition ──────────────────────────────────────────── */

test('food entries total and recompute nutrition', () => {
  const { repo, close } = setup();
  const date = '2026-10-01';

  assert.deepEqual(repo.foodTotals(date), { calories: 800, protein: 20, count: 2 });

  const added = repo.addFoodEntry({
    date,
    meal: 'Dinner',
    main_food: 'Roti',
    calories: 200,
    protein: 6
  });
  assert.equal(added.id, 'fe_2026-10-01_2');
  assert.equal(added.sort_order, 2);
  assert.deepEqual(repo.foodTotals(date), { calories: 1000, protein: 26, count: 3 });

  repo.deleteFoodEntry(added.id);
  assert.equal(repo.foodEntries(date).length, 2);

  const day = repo.recomputeNutrition(date, { workoutBurn: 200, watchBurn: 60 });
  assert.equal(day.target, 2300);
  assert.equal(day.food_consumed, 800);
  assert.equal(day.food_deficit, 1500);
  assert.equal(day.total_deficit, 1760);
  assert.equal(day.status, '🔥 ON TRACK');
  assert.equal(day.updated_at, NOW);

  close();
});

test('the food catalogue can be edited', () => {
  const { repo, close } = setup();

  assert.equal(repo.foods().length, 3);
  assert.equal(repo.food('Idli').calories, 150);

  repo.saveFood({ name: 'Pongal', meal_types: 'Breakfast', category: 'Main', calories: 250 });
  assert.equal(repo.food('Pongal').calories, 250);

  repo.saveFood({ name: 'Pongal', calories: 260 });
  assert.equal(repo.food('Pongal').calories, 260);
  assert.equal(repo.food('Pongal').category, 'Main', 'unspecified fields are preserved');

  repo.deleteFood('Pongal');
  assert.equal(repo.food('Pongal'), null);

  close();
});

/* ── work ──────────────────────────────────────────────────────── */

test('work days are saved by date, not by sheet row', () => {
  const { repo, close } = setup();

  assert.equal(repo.workDay('2026-10-01').planned_occurrence, '2');
  assert.equal(repo.workDays().length, 2);

  repo.saveWorkDay('2026-10-01', { actual_report: 'TIME', notes: 'updated' });
  const saved = repo.workDay('2026-10-01');
  assert.equal(saved.id, 'wd_2026-10-01');
  assert.equal(saved.actual_report, 'TIME');
  assert.equal(saved.notes, 'updated');
  assert.equal(saved.planned_report, 'INPUT', 'existing values survive');

  repo.saveWorkDay('2026-10-03', { planned_report: 'INPUT' });
  assert.equal(repo.workDay('2026-10-03').planned_occurrence, '');

  close();
});

/* ── countdowns + aims ────────────────────────────────────────── */

test('aims expose their countdown through the real foreign key', () => {
  const { repo, close } = setup();

  const aims = repo.aims();
  const exam = aims.find((a) => a.id === 'a1');
  assert.equal(exam.countdown_id, 'c1');
  assert.equal(exam.countdown_title, 'Exam');
  assert.equal(exam.countdown_deadline, '2026-12-20');

  assert.equal(aims.find((a) => a.id === 'a2').countdown_title, null);
  assert.deepEqual(repo.aimEntries('a1').map((e) => e.id), ['ae1', 'ae2']);

  const added = repo.addAimEntry({ aim_id: 'a1', date: '2026-12-08', text: 'next' });
  assert.equal(added.type, 'step');
  assert.equal(repo.aimEntries('a1').length, 3);

  repo.deleteAimEntry(added.id);
  assert.equal(repo.aimEntries('a1').length, 2);

  close();
});

/* ── streak ────────────────────────────────────────────────────── */

test('streak uses overrides and the 30-day window ending on the given date', () => {
  const { repo, close } = setup();

  const streak = repo.streak('2026-12-10');
  assert.equal(streak.days.length, 30);
  assert.equal(streak.days[0].date, '2026-11-11');
  assert.equal(streak.days[29].date, '2026-12-10');
  assert.equal(streak.current, 1);
  assert.equal(streak.longest, 1);
  assert.equal(streak.today, true);

  // Without the manual NO, 09-Dec is 67% and still off; force it ON.
  repo.setStreakOverride('2026-12-09', 'YES');
  assert.equal(repo.streak('2026-12-10').current, 2);

  repo.setStreakOverride('2026-12-09', '');
  assert.equal(repo.streakOverrides()['2026-12-09'], undefined);

  close();
});

/* ── aggregates + export ──────────────────────────────────────── */

test('aims can be saved and deleting one removes its entries', () => {
  const { repo, close } = setup();

  const created = repo.saveAim({
    title: 'Ship', notes: 'note', start_date: '2027-01-01', countdown_id: 'c1'
  });
  assert.match(created.id, /^aim_/);
  assert.equal(repo.aims().length, 3);

  const entry = repo.addAimEntry({ aim_id: created.id, date: '2027-01-02', text: 'step 1' });
  assert.equal(repo.aimEntries(created.id).length, 1);

  repo.saveAim({ id: created.id, notes: 'edited' });
  assert.equal(repo.aim(created.id).notes, 'edited');
  assert.equal(repo.aim(created.id).title, 'Ship', 'unspecified fields survive');

  repo.deleteAim(created.id);
  assert.equal(repo.aims().length, 2);
  assert.equal(repo.aimEntries(created.id).length, 0, 'entries cascade');

  assert.equal(repo.deleteAimEntry(entry.id), undefined);
  close();
});

test('countdowns can be saved, toggled and deleted', () => {
  const { repo, close } = setup();

  const created = repo.saveCountdown({ title: 'Launch', deadline: '2027-03-01', notes: 'ship' });
  assert.match(created.id, /^cd_/);
  assert.equal(repo.countdowns().length, 3);

  repo.setCountdownStatus(created.id, 'done');
  assert.equal(repo.countdowns().find((c) => c.id === created.id).status, 'done');

  repo.saveCountdown({ id: created.id, title: 'Launch v2' });
  const updated = repo.countdowns().find((c) => c.id === created.id);
  assert.equal(updated.title, 'Launch v2');
  assert.equal(updated.status, 'done', 'unspecified fields survive');
  assert.equal(updated.deadline, '2027-03-01');

  repo.deleteCountdown(created.id);
  assert.equal(repo.countdowns().length, 2);

  close();
});

test('day and dashboard aggregate the same numbers as the individual calls', () => {
  const { repo, close } = setup();
  const date = '2026-12-10';

  const day = repo.day(date);
  assert.equal(day.entries.length, 4);
  assert.deepEqual(day.completion, { yes: 3, no: 1, partial: 0, total: 4, pct: 75 });
  assert.equal(day.notes.positive.length, 4);
  assert.equal(day.health.water, 3);

  const dash = repo.dashboard(date);
  assert.deepEqual(dash.completion, day.completion);
  assert.equal(dash.streak.current, 1);
  assert.equal(dash.byHead.Morning.pct, 100);
  assert.equal(dash.byHead.Work.pct, 0);

  const exported = repo.exportBundle();
  assert.equal(exported.meta.timeZone, 'Asia/Kolkata');
  assert.equal(exported.sheets['MASTER TRACKER'].rows.length > 0, true);
  assert.equal(exported.sheets.COUNTDOWNS.rows.length, 2);
  assert.match(repo.exportJSON(), /"MASTER DATA"/);

  close();
});
