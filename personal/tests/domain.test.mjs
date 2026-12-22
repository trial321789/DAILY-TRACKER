import test from 'node:test';
import assert from 'node:assert/strict';

import { civil, legacyWeekNumber } from '../src/core/datetime.js';
import {
  parseDayList,
  checkAlternateDay,
  isTaskVisible,
  tasksForDate
} from '../src/domain/schedule.js';
import {
  completionFromStatuses,
  completionByHead
} from '../src/domain/tracker.js';
import {
  isDayOn,
  computeStreak,
  buildStreakWindow,
  STREAK_THRESHOLD
} from '../src/domain/streak.js';
import {
  nutritionDay,
  statusForDeficit,
  sumFoodEntries,
  NUTRITION_STATUS
} from '../src/domain/nutrition.js';
import { watchBurn, workoutBurn } from '../src/domain/burn.js';
import { parseNoteCell, serializeNoteItems, noteProgress } from '../src/domain/notes.js';
import { slotForFood, defaultsFromCatalogue, mealTotals } from '../src/domain/food.js';

/* ── schedule ───────────────────────────────────────────────────── */

test('day lists parse names, abbreviations and duplicates', () => {
  assert.deepEqual(parseDayList('MON,WED'), [1, 3]);
  assert.deepEqual(parseDayList('monday, Sunday'), [1, 0]);
  assert.deepEqual(parseDayList('MON,MON,TUE'), [1, 2]);
  assert.deepEqual(parseDayList('nope'), []);
});

test('legacy week parity is preserved at the boundary dates used by the fixture', () => {
  assert.equal(legacyWeekNumber(civil(2026, 11, 10)), 50); // Week A
  assert.equal(legacyWeekNumber(civil(2026, 11, 14)), 51); // Week B
});

test('alternate-day rules match the legacy behaviour', () => {
  const thursday = civil(2026, 11, 10); // Week A, dow 4
  const mondayA = civil(2026, 11, 7);   // Week A, dow 1
  const mondayB = civil(2026, 11, 14);  // Week B, dow 1

  const wake = { alternate_days: '' };
  const bath = { alternate_days: 'MON,WED' };
  const deep = { alternate_days: 'WeekA' };
  const walk = { alternate_days: 'MON|WeekA' };

  assert.equal(isTaskVisible(wake, thursday), true);
  assert.equal(isTaskVisible(bath, thursday), false);
  assert.equal(isTaskVisible(deep, thursday), true);
  assert.equal(isTaskVisible(walk, thursday), false);

  assert.equal(isTaskVisible(bath, mondayA), true);
  assert.equal(isTaskVisible(walk, mondayA), true);
  assert.equal(isTaskVisible(deep, mondayB), false);
  assert.equal(isTaskVisible(walk, mondayB), false);
  assert.equal(isTaskVisible(bath, mondayB), true);

  assert.deepEqual(
    tasksForDate([wake, bath, deep, walk], mondayA).map((t) => t.alternate_days),
    ['', 'MON,WED', 'WeekA', 'MON|WeekA']
  );
});

test('checkAlternateDay tolerates a missing rule', () => {
  assert.equal(checkAlternateDay('', 0, false), true);
  assert.equal(checkAlternateDay(null, 3, true), true);
});

/* ── tracker ────────────────────────────────────────────────────── */

test('completion ignores blanks and rounds like the legacy dashboard', () => {
  assert.deepEqual(
    completionFromStatuses(['YES', 'yes', 'NO', 'PARTIAL', '', null]),
    { yes: 2, no: 1, partial: 1, total: 4, pct: 50 }
  );
  assert.deepEqual(completionFromStatuses([]), { yes: 0, no: 0, partial: 0, total: 0, pct: 0 });
});

test('completion groups by task head and keeps unknown tasks', () => {
  const tasks = new Map([
    ['a', { head: 'Morning' }],
    ['b', { head: 'Work' }]
  ]);
  const entries = [
    { task_id: 'a', status: 'YES' },
    { task_id: 'a', status: 'NO' },
    { task_id: 'b', status: 'YES' },
    { task_id: 'ghost', status: 'YES' }
  ];

  const byHead = completionByHead(entries, tasks);
  assert.equal(byHead.Morning.total, 2);
  assert.equal(byHead.Morning.pct, 50);
  assert.equal(byHead.Work.pct, 100);
  assert.equal(byHead[''].yes, 1);
});

/* ── streak ─────────────────────────────────────────────────────── */

test('a day is on at exactly the 70% threshold', () => {
  assert.equal(STREAK_THRESHOLD, 70);
  assert.equal(isDayOn({ pct: 70, total: 1 }), true);
  assert.equal(isDayOn({ pct: 69, total: 1 }), false);
  assert.equal(isDayOn({ pct: 0, total: 0 }), false);
});

test('manual overrides beat computed completion', () => {
  assert.equal(isDayOn({ pct: 0, total: 0, manual: 'YES' }), true);
  assert.equal(isDayOn({ pct: 100, total: 10, manual: 'NO' }), false);
  assert.equal(isDayOn({ pct: 100, total: 10, manual: 'yes' }), true);
});

test('streak counts current, longest and total runs', () => {
  const days = [
    { date: '2026-12-01', on: true },
    { date: '2026-12-02', on: true },
    { date: '2026-12-03', on: false },
    { date: '2026-12-04', on: true }
  ];
  assert.deepEqual(computeStreak(days), {
    current: 1,
    longest: 2,
    total: 3,
    today: true
  });
});

test('streak window applies overrides and completion stats', () => {
  const result = buildStreakWindow({
    endDate: civil(2026, 11, 10),
    dayCount: 5,
    overrides: { '2026-12-09': 'NO' },
    statsByDate: {
      '2026-12-06': { pct: 90, total: 10 },
      '2026-12-07': { pct: 80, total: 10 },
      '2026-12-08': { pct: 50, total: 10 },
      '2026-12-09': { pct: 100, total: 10 },
      '2026-12-10': { pct: 75, total: 4 }
    }
  });

  assert.deepEqual(result.days.map((d) => d.date), [
    '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10'
  ]);
  assert.deepEqual(result.days.map((d) => d.on), [true, true, false, false, true]);
  assert.equal(result.current, 1);
  assert.equal(result.longest, 2);
  assert.equal(result.total, 3);
  assert.equal(result.today, true);
});

/* ── nutrition + burn ───────────────────────────────────────────── */

test('nutrition status bands match the stored legacy strings', () => {
  assert.equal(statusForDeficit(500), NUTRITION_STATUS.ON_TRACK);
  assert.equal(statusForDeficit(499), NUTRITION_STATUS.NEED_MORE);
  assert.equal(statusForDeficit(0), NUTRITION_STATUS.HIGH_DEFICIT_NEEDED);
  assert.equal(statusForDeficit(-10), NUTRITION_STATUS.HIGH_DEFICIT_NEEDED);
});

test('nutrition day computes both deficits', () => {
  const day = nutritionDay({ foodCalories: 1800, workoutBurn: 200, watchBurn: 60 });
  assert.equal(day.target, 2300);
  assert.equal(day.foodDeficit, 500);
  assert.equal(day.totalDeficit, 760);
  assert.equal(day.status, NUTRITION_STATUS.ON_TRACK);
});

test('watch and workout burn round the same way as the backend', () => {
  assert.equal(watchBurn(5000), 200);
  assert.equal(watchBurn('2500'), 100);
  assert.equal(watchBurn(null), 0);

  const tasks = new Map([
    ['a', { burn_calories: 20 }],
    ['b', { burn_calories: 100 }]
  ]);
  assert.equal(
    workoutBurn(
      [
        { task_id: 'a', status: 'YES' },
        { task_id: 'b', status: 'NO' },
        { task_id: 'a', status: 'yes' },
        { task_id: 'ghost', status: 'YES' }
      ],
      tasks
    ),
    40
  );
});

test('food sums round calories and keep one decimal of protein', () => {
  assert.deepEqual(
    sumFoodEntries([
      { calories: 300, protein: 8 },
      { calories: 500, protein: 12.34 }
    ]),
    { calories: 800, protein: 20.3, count: 2 }
  );
  assert.deepEqual(mealTotals([{ calories: 120, protein: 5.05 }]), {
    calories: 120,
    protein: 5.1
  });
});

/* ── notes ──────────────────────────────────────────────────────── */

test('note cells decode and re-encode the legacy prefixes', () => {
  const cell = '✓ Morning walk\n✕ Evening walk\n⊘ Skipped sugar\nNeutral thought';
  const items = parseNoteCell(cell);

  assert.deepEqual(items.map((i) => i.status), ['done', 'pending', 'ignored', '']);
  assert.deepEqual(items.map((i) => i.text), [
    'Morning walk', 'Evening walk', 'Skipped sugar', 'Neutral thought'
  ]);
  assert.equal(serializeNoteItems(items), cell);
});

test('note parsing drops blank lines and tolerates CRLF', () => {
  const items = parseNoteCell('✓ a\r\n\r\n✕ b\r\n');
  assert.equal(items.length, 2);
});

test('note progress excludes ignored items from the denominator', () => {
  const progress = noteProgress([
    { text: 'a', status: 'done' },
    { text: 'b', status: 'pending' },
    { text: 'c', status: 'ignored' },
    { text: 'd', status: '' }
  ]);
  assert.deepEqual(progress, { total: 3, done: 1, pct: 33 });
});

/* ── food catalogue ─────────────────────────────────────────────── */

test('food category and sub-category map to meal slots', () => {
  assert.equal(slotForFood({ category: 'Main' }), 'main');
  assert.equal(slotForFood({ category: 'Gravy', sub_category: 'Kolambu' }), 'kolambu');
  assert.equal(slotForFood({ category: 'Side', sub_category: 'Side1' }), 'side1');
  assert.equal(slotForFood({ category: 'Side', sub_category: 'Side2' }), 'side2');
  assert.equal(slotForFood({ category: 'Gravy', sub_category: 'Other' }), null);
  assert.equal(slotForFood(null), null);
});

test('defaults are built per meal slot without overwriting the first default', () => {
  const foods = [
    { name: 'Idli', meal_types: 'Breakfast', category: 'Main', is_default: 1, default_qty: 2 },
    { name: 'Dosa', meal_types: 'Breakfast', category: 'Main', is_default: 1, default_qty: 1 },
    { name: 'Sambar', meal_types: 'Lunch,Dinner', category: 'Gravy', sub_category: 'Kolambu', is_default: 1, default_qty: 1 },
    { name: 'Rice', meal_types: 'Lunch', category: 'Main', is_default: 0, default_qty: 1 }
  ];

  const defaults = defaultsFromCatalogue(foods);
  assert.deepEqual(defaults.Breakfast.main, { name: 'Idli', qty: 2 });
  assert.deepEqual(defaults.Lunch.kolambu, { name: 'Sambar', qty: 1 });
  assert.deepEqual(defaults.Dinner.kolambu, { name: 'Sambar', qty: 1 });
  assert.equal(defaults.Lunch.main, undefined);
});
