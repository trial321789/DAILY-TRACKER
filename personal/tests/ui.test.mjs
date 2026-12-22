import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { createStore } from '../src/ui/store.js';
import { parseRoute, toHash, sameRoute, TABS } from '../src/ui/router.js';
import {
  dateLabel, statusGlyph, statusLabel, nextStatus, nextNoteStatus, pct,
  progressText, stripEmoji, calories, escapeHtml,
  minutesOfTime, parseTimeRange, formatTimeRange, prettyTimeRange
} from '../src/ui/format.js';
import {
  buildRoutineView, buildHealthView, buildNotesView, buildFoodView,
  buildRemindersView, buildCountdownView, buildAimsView,
  buildDashboardView, buildWorkView, buildMasterView, buildWorkoutView,
  buildRouteView, relativeDays, foodSessionKeys
} from '../src/ui/view-model.js';
import { renderApp, renderOnboarding } from '../src/ui/render.js';
import { tourStep } from '../src/ui/tour.js';
import { importBundle } from '../src/data/importers.js';
import { createMemoryRepository } from '../src/data/memory-repository.js';
import { todayISO } from '../src/core/datetime.js';

const bundle = JSON.parse(
  readFileSync(new URL('./fixtures/export-sample.json', import.meta.url), 'utf8')
);
const NOW = '2026-12-10T12:00:00.000Z';

function demo() {
  const imported = importBundle(bundle, { now: NOW });
  return { repo: createMemoryRepository(imported.tables, { clock: () => NOW }), tables: imported.tables };
}

/* ── store ─────────────────────────────────────────────────────── */

test('store merges patches and notifies subscribers once per change', () => {
  const store = createStore({ count: 0, tab: 'routine' });
  const seen = [];
  const off = store.subscribe((state) => seen.push(state.count));

  store.set({ count: 1 });
  store.set((state) => ({ count: state.count + 1 }));
  store.set({ tab: 'health' });

  assert.deepEqual(seen, [1, 2, 2]);
  assert.equal(store.get().tab, 'health');
  assert.equal(store.select((s) => s.count), 2);

  off();
  store.set({ count: 9 });
  assert.deepEqual(seen, [1, 2, 2]);
});

test('store ignores empty updates', () => {
  const store = createStore({ a: 1 });
  let calls = 0;
  store.subscribe(() => calls++);
  store.set(null);
  store.set({});
  assert.equal(calls, 0);
});

/* ── router ───────────────────────────────────────────────────── */

test('route parsing validates tab and date', () => {
  assert.deepEqual(parseRoute(''), { tab: 'dashboard', date: '' });
  assert.deepEqual(parseRoute('#health'), { tab: 'health', date: '' });
  assert.deepEqual(parseRoute('#dashboard/2026-12-10'), { tab: 'dashboard', date: '2026-12-10' });
  assert.deepEqual(parseRoute('#nope/2026-12-10'), { tab: 'dashboard', date: '2026-12-10' });
  assert.deepEqual(parseRoute('#notes/not-a-date'), { tab: 'notes', date: '' });
});

test('hash building round-trips and compares routes', () => {
  assert.equal(toHash({ tab: 'health' }), '#health');
  assert.equal(toHash({ tab: 'routine', date: '2026-12-10' }), '#routine/2026-12-10');
  assert.equal(toHash({ tab: 'bogus' }), '#dashboard');

  for (const tab of TABS) {
    assert.deepEqual(parseRoute(toHash({ tab, date: '2026-12-10' })), { tab, date: '2026-12-10' });
  }

  assert.equal(sameRoute({ tab: 'routine', date: '' }, { tab: 'routine', date: '' }), true);
  assert.equal(sameRoute({ tab: 'routine', date: '' }, { tab: 'routine', date: '2026-12-10' }), false);
});

/* ── format ───────────────────────────────────────────────────── */

test('dates and statuses format for display', () => {
  assert.equal(dateLabel('2026-12-10'), 'Thu, 10 Dec 2026');
  assert.equal(dateLabel(''), '');
  assert.equal(dateLabel('2026-02-31'), '');

  assert.equal(statusGlyph('YES'), '✓');
  assert.equal(statusGlyph('no'), '✕');
  assert.equal(statusGlyph('PARTIAL'), '◐');
  assert.equal(statusGlyph(''), '·');

  assert.equal(statusLabel('YES'), 'Done');
  assert.equal(statusLabel('WHATEVER'), 'WHATEVER');

  assert.equal(pct(3, 4), 75);
  assert.equal(pct(1, 0), 0);
  assert.equal(progressText({ yes: 3, total: 4, pct: 75 }), '3 / 4 · 75%');

  assert.equal(stripEmoji('🔥 ON TRACK'), 'ON TRACK');
  assert.equal(calories(2300), '2,300');
  assert.equal(escapeHtml('<b>"x" & y</b>'), '&lt;b&gt;&quot;x&quot; &amp; y&lt;/b&gt;');
});

test('legacy time ranges parse and format back', () => {
  assert.equal(minutesOfTime('4:40AM – 5:00 AM'), 4 * 60 + 40);
  assert.equal(minutesOfTime('10:00 AM – 10:30 AM'), 10 * 60);
  assert.equal(minutesOfTime('7:30 PM – 8:15 PM'), 19 * 60 + 30);
  assert.equal(minutesOfTime(''), null);

  assert.deepEqual(parseTimeRange('4:40AM – 5:00 AM'), { start: '04:40', end: '05:00' });
  assert.deepEqual(parseTimeRange(''), { start: '', end: '' });

  assert.equal(formatTimeRange('04:40', '05:00'), '4:40 AM – 5:00 AM');
  assert.equal(formatTimeRange('19:30', ''), '7:30 PM');
  assert.equal(formatTimeRange('', '05:00'), '');
});

test('times display in 12-hour AM/PM', () => {
  assert.equal(prettyTimeRange('05:30 – 06:00'), '5:30 AM – 6:00 AM');
  assert.equal(prettyTimeRange('14:00 – 16:00'), '2:00 PM – 4:00 PM');
  assert.equal(prettyTimeRange('9.15'), '9:15 AM');
  assert.equal(prettyTimeRange(''), '');
  assert.equal(prettyTimeRange('noon-ish'), 'noon-ish');
});

test('status cycles through every state and back', () => {
  const order = [];
  let status = '';
  for (let i = 0; i < 4; i++) {
    status = nextStatus(status);
    order.push(status);
  }
  assert.deepEqual(order, ['YES', 'NO', 'PARTIAL', '']);
});

test('note status cycles through the legacy prefixes and back', () => {
  const order = [];
  let status = '';
  for (let i = 0; i < 4; i++) {
    status = nextNoteStatus(status);
    order.push(status);
  }
  assert.deepEqual(order, ['done', 'pending', 'ignored', '']);
});

/* ── view models against the fixture ─────────────────────────── */

test('routine view groups tasks by head and reports the day', () => {
  const { repo } = demo();
  // Keep this test about the task list: a workout with no time is not
  // merged into the To Do schedule (that has its own test below).
  repo.setSetting('workout.items', JSON.stringify([
    { id: 'x', name: 'X', kind: 'physical', burn: 10, time: '' }
  ]));
  const view = buildRoutineView(repo, '2026-12-10');

  assert.equal(view.header.date, '2026-12-10');
  assert.equal(view.header.text, '3 / 4 · 75%');
  assert.equal(view.header.abandoned, false);

  // Linear by time, grouped only by time-of-day section. Walk is
  // `MON|WeekA`, so it is absent on a Thursday but present on a Monday.
  const filled = view.sections.filter((section) => section.tasks.length);
  assert.deepEqual(filled.map((section) => section.key), ['early', 'morning']);
  assert.deepEqual(filled[0].tasks.map((t) => [t.area, t.status, t.glyph]), [
    ['Wake up', 'YES', '✓']
  ]);
  assert.deepEqual(filled[1].tasks.map((t) => t.area), ['Bath', 'Deep work']);
  assert.equal(filled[1].tasks[1].statusLabel, 'Missed');
  assert.equal(filled[0].tasks[0].category, 'Morning');

  const monday = buildRoutineView(repo, '2026-12-07');
  assert.ok(monday.sections.some((s) => s.tasks.some((t) => t.area === 'Walk')));
});

test('workout sessions join the To Do list at their time', () => {
  const { repo } = demo();
  repo.setSetting('workout.items', JSON.stringify([
    { id: 'run', name: 'Running', kind: 'physical', burn: 100, time: '18:00' }
  ]));
  repo.setSetting('workout.log.2026-12-10', JSON.stringify({ run: 'YES' }));

  const view = buildRoutineView(repo, '2026-12-10');
  const tasks = view.sections.flatMap((section) => section.tasks);
  const run = tasks.find((task) => task.workoutId === 'run');

  assert.ok(run, 'the workout is in the day list');
  assert.equal(run.workout, true);
  assert.equal(run.area, 'Running');
  assert.equal(run.status, 'YES');
  assert.equal(run.section, 'evening');
});

test('health view builds slots from the hour window', () => {
  const { repo } = demo();
  const view = buildHealthView(repo, '2026-12-10');

  const water = view.habits.find((h) => h.key === 'water');
  assert.equal(water.value, 3);
  // Default window 9 am - 6 pm, one slot every 20 minutes.
  assert.equal(water.target, 27);
  assert.equal(water.pct, 11);

  const fresh = buildHealthView(repo, '2026-12-11');
  assert.equal(fresh.habits.find((h) => h.key === 'water').target, 27);
  assert.equal(fresh.habits.find((h) => h.key === 'break_count').target, 9);

  // Activity moved to the Workout screen; steps are split phone/watch.
  const workout = buildWorkoutView(repo, '2026-12-10');
  assert.equal(workout.steps.total, 5000);
  assert.equal(workout.steps.phone, 5000);
  assert.equal(workout.steps.watch, 0);

  repo.setSetting('activity.watch_steps.2026-12-10', '1500');
  const split = buildWorkoutView(repo, '2026-12-10');
  assert.equal(split.steps.watch, 1500);
  assert.equal(split.steps.phone, 3500);

  // Real exercises by default, not the To Do tasks.
  assert.equal(workout.items.length, 8);
  assert.equal(workout.groups.find((g) => g.key === 'physical').items.length, 6);
  assert.equal(workout.groups.find((g) => g.key === 'mind').items.length, 2);
  assert.equal(workout.burned, 0);

  // An edited catalogue plus the day's log drives the burn total.
  repo.setSetting('workout.items', JSON.stringify([{ id: 'x', name: 'X', kind: 'physical', burn: 10 }]));
  repo.setSetting('workout.log.2026-12-10', JSON.stringify({ x: 'YES' }));
  const custom = buildWorkoutView(repo, '2026-12-10');
  assert.equal(custom.items.length, 1);
  assert.equal(custom.items[0].statusLabel, 'Done');
  assert.equal(custom.burned, 10);

  // Timestamped drill-down buttons, toggled individually.
  assert.equal(water.grid.length, 27);
  assert.equal(water.grid.filter((cell) => cell.on).length, 3);
  // Water runs every 20 minutes from 9 am.
  assert.deepEqual(
    water.grid.slice(0, 4).map((cell) => cell.time),
    ['9:00 AM', '9:20 AM', '9:40 AM', '10:00 AM']
  );
  assert.equal(water.hint, '9 am – 6 pm · every 20 min');

  const breaks = view.habits.find((h) => h.key === 'break_count');
  assert.equal(breaks.grid[0].time, '9:00 AM');
  assert.equal(breaks.grid[1].time, '10:00 AM');
  assert.equal(breaks.grid[0].sub, '5 min');
  assert.equal(breaks.hint, '9 am – 6 pm · 5 min break every 1 hour');
});

test('the workout tab renders exercise cards and a quick add form', () => {
  const { repo } = demo();
  const route = { tab: 'workout', date: '2026-12-10' };
  const view = buildRouteView(repo, route);
  const html = renderApp(view, route, {});

  assert.match(html, /class="workout-item/);
  assert.match(html, /class="workout-status"/);
  assert.match(html, /class="workout-burn"/);
  assert.match(html, /data-action="workout-toggle"/);
  assert.match(html, /data-form="workout-add"/);
  assert.match(html, /data-form="activity-save"/);
  // Real exercises, not the To Do rows.
  assert.match(html, /Push ups/);
  assert.match(html, /Plank/);
  assert.doesNotMatch(html, /class="task /);
});

test('a section window can be narrowed and custom sections are added', () => {
  const { repo } = demo();
  repo.setSetting('health.windows', JSON.stringify({ water: { start: 10, end: 12 } }));
  repo.setSetting('health.custom', JSON.stringify([
    { id: 'custom-a', title: 'Stretch', start: 8, end: 10, interval: 30, icon: 'leaf' }
  ]));

  const view = buildHealthView(repo, '2026-12-10');
  const water = view.habits.find((h) => h.key === 'water');
  assert.equal(water.target, 6); // 2 hours, every 20 min
  assert.equal(water.grid[0].time, '10:00 AM');
  assert.equal(water.window.start, 10);

  const custom = view.habits.find((h) => h.key === 'custom-a');
  assert.ok(custom);
  assert.equal(custom.label, 'Stretch');
  assert.equal(custom.target, 4); // 8-10 am, every 30 min
  assert.equal(custom.editable, true);
  assert.equal(view.customCount, 1);
});

test('notes view decodes prefixes and computes per-category progress', () => {
  const { repo } = demo();
  const view = buildNotesView(repo, '2026-12-10');

  const positive = view.categories.find((c) => c.key === 'positive');
  assert.deepEqual(positive.items.map((i) => i.status), ['done', 'pending', 'ignored', '']);
  assert.deepEqual(positive.progress, { total: 3, done: 1, pct: 33 });

  assert.equal(view.categories.find((c) => c.key === 'office').progress.done, 1);
});

test('dashboard view is cumulative, not one empty day', () => {
  const { repo } = demo();
  const view = buildDashboardView(repo, '2026-12-10');

  assert.equal(view.today.pct, 75);
  assert.equal(view.overallPct, 67, 'all history: 6 of 9 entries');
  assert.ok(view.history.days >= 1);
  assert.ok(view.history.yes >= 3);
  assert.ok(view.history.notesTotal > 0);
  assert.ok(view.history.recent.some((day) => day.date === '2026-12-10' && day.pct === 75));

  assert.equal(view.streak.current, 1);

  // Mini calendar for the chosen month.
  assert.equal(view.month.key, '2026-12');
  assert.equal(view.month.days.length, 31);
  assert.equal(view.month.days[9].date, '2026-12-10');
  assert.equal(view.month.days[9].pct, 75);
  const today = todayISO();
  const upcoming = view.month.days.find((day) => day.date > today);
  if (upcoming) assert.equal(upcoming.future, true);
  const elapsedDay = view.month.days.find((day) => day.date < today);
  if (elapsedDay) assert.equal(elapsedDay.future, false);
  assert.equal(view.month.stats.tracked, 3);
  assert.equal(view.month.stats.completion, 67);
  assert.equal(view.month.stats.peak.date, '2026-12-10');
  assert.equal(view.month.stats.weak.date, '2026-12-08');

  const other = buildDashboardView(repo, '2026-12-10', '2026-11');
  assert.equal(other.month.key, '2026-11');
  assert.equal(other.month.days.length, 30);
});

test('history aggregates every tracked day', () => {
  const { repo } = demo();
  const history = repo.history();
  assert.equal(repo.completionDays('2026-12-01', '2026-12-31').length, 3);

  assert.ok(history.days >= 1);
  assert.ok(history.yes >= 3);
  assert.ok(history.recent.length >= 1);
  assert.ok(history.firstDate <= history.lastDate);
  assert.ok(history.healthDays >= 1);
});

test('food view groups entries by meal and shows stored nutrition', () => {
  const { repo } = demo();
  const view = buildFoodView(repo, '2026-10-01');

  const breakfast = view.meals.find((m) => m.meal === 'Breakfast');
  const lunch = view.meals.find((m) => m.meal === 'Lunch');
  assert.equal(breakfast.items.length, 1);
  assert.equal(breakfast.totals.calories, 300);
  assert.equal(lunch.items[0].kolambu, 'Sambar');

  // Add-form options come from the catalogue, per meal and slot.
  assert.deepEqual(
    breakfast.options.map((o) => [o.name, o.slot]),
    [['Idli', 'main']]
  );
  assert.deepEqual(
    lunch.options.map((o) => [o.name, o.slot]),
    [['Rice', 'main'], ['Sambar', 'kolambu']]
  );
  assert.deepEqual(view.meals.find((m) => m.meal === 'Morning Break').options, []);

  assert.deepEqual(view.totals, { calories: 800, protein: 20, count: 2 });
  assert.equal(view.nutrition.source, 'stored');
  assert.equal(view.nutrition.consumed, 800);
  assert.equal(view.nutrition.deficit, 1700, 'stored total is preserved verbatim');
  assert.equal(view.empty, false);
});

test('food view computes nutrition when no summary row exists', () => {
  const { repo } = demo();
  const view = buildFoodView(repo, '2026-12-10');

  assert.equal(view.empty, true);
  assert.equal(view.nutrition.source, 'computed');
  assert.equal(view.nutrition.target, 2300);
  assert.equal(view.nutrition.consumed, 0);
  assert.ok(view.meals.every((m) => m.items.length === 0));
});

test('relative day labels read naturally', () => {
  assert.equal(relativeDays(0), 'today');
  assert.equal(relativeDays(1), 'tomorrow');
  assert.equal(relativeDays(-1), 'yesterday');
  assert.equal(relativeDays(5), 'in 5 days');
  assert.equal(relativeDays(-3), '3 days ago');
  assert.equal(relativeDays(null), '');
});

test('reminders split upcoming from past and keep type icons', () => {
  const { repo } = demo();
  const view = buildRemindersView(repo, '2026-12-10');

  assert.equal(view.upcoming.length, 1);
  assert.equal(view.upcoming[0].id, 'cal_2');
  assert.equal(view.upcoming[0].distance, 'today');
  assert.match(view.upcoming[0].icon, /<svg/);

  assert.equal(view.past.length, 1);
  assert.equal(view.past[0].id, 'cal_1');
  assert.match(view.past[0].icon, /<svg/);
  assert.equal(view.past[0].days, -70);
});

test('countdowns show whole days left and past deadlines', () => {
  const { repo } = demo();

  const view = buildCountdownView(repo, '2026-12-10');
  assert.deepEqual(view.countdowns.map((c) => [c.id, c.daysLeft, c.past]), [
    ['c1', 10, false],
    ['c2', 36, false]
  ]);

  const later = buildCountdownView(repo, '2026-12-25');
  assert.equal(later.countdowns[0].daysLeft, -5);
  assert.equal(later.countdowns[0].past, true);
});

test('aims carry their countdown link and entries', () => {
  const { repo } = demo();
  const view = buildAimsView(repo);

  const exam = view.aims.find((a) => a.id === 'a1');
  assert.equal(exam.countdown_title, 'Exam');
  assert.equal(exam.countdown_deadline, '2026-12-20');
  assert.equal(exam.entryCount, 2);
  assert.equal(exam.lastEntry.id, 'ae2');
  assert.equal(exam.startLabel, 'Tue, 1 Dec 2026');

  const unlinked = view.aims.find((a) => a.id === 'a2');
  assert.equal(unlinked.countdown_title, null);
  assert.equal(unlinked.entryCount, 0);
});

test('work view reads and writes the daily report', () => {
  const { repo } = demo();
  const before = buildWorkView(repo, '2026-12-10');
  assert.equal(before.canEdit, true);
  assert.equal(before.exists, false);
  assert.equal(before.day.actual_report, '');
  assert.deepEqual(before.monthDays, []);

  repo.saveWorkDay('2026-12-10', { planned_report: 'SAMPLE', actual_report: 'DONE' });
  const after = buildWorkView(repo, '2026-12-10');
  assert.equal(after.exists, true);
  assert.equal(after.day.actual_report, 'DONE');
  assert.equal(after.monthDays.length, 1);
  assert.equal(after.monthDays[0].done, true);
  assert.deepEqual(after.monthProgress, { done: 1, total: 1 });
});

test('master view groups tasks without the old events list', () => {
  const { repo } = demo();
  const view = buildMasterView(repo);

  assert.ok(view.tasks.length > 0);
  assert.ok(view.sections.some((section) => section.tasks.length > 0));
  assert.equal(view.tasks[0].area, 'Wake up', 'earliest time first');
  assert.equal(view.alternateOptions.length, view.tasks.length);
  assert.equal(view.canEditTasks, true);
  assert.equal(view.events, undefined);

  const first = view.tasks[0];
  repo.saveTask({ id: first.id, area: first.area, planned_time: '07:45' });
  assert.equal(repo.task(first.id).planned_time, '07:45');

  // The food catalogue is editable from the same view.
  repo.saveFood({ name: 'Test snack', calories: 123, protein: 4 });
  assert.ok(buildMasterView(repo).foods.some((food) => food.name === 'Test snack'));
  repo.deleteFood('Test snack');
  assert.ok(!buildMasterView(repo).foods.some((food) => food.name === 'Test snack'));
});

test('food catalogue cards group into eating sessions', () => {
  assert.deepEqual(foodSessionKeys({ meal_types: 'Breakfast, Lunch' }), ['morning', 'lunch']);
  assert.deepEqual(foodSessionKeys({ meal_types: 'Morning Break' }), ['morning-break']);
  assert.deepEqual(foodSessionKeys({ meal_types: 'Evening Snack' }), ['evening-break']);
  assert.deepEqual(foodSessionKeys({ meal_types: 'Early Morning, Dinner' }), ['early', 'dinner']);
  assert.deepEqual(foodSessionKeys({ meal_types: '' }), []);

  const { repo } = demo();
  const view = buildMasterView(repo);
  assert.deepEqual(
    view.foodSections.map((section) => section.key),
    ['early', 'morning', 'morning-break', 'lunch', 'evening-break', 'dinner']
  );
  assert.ok(view.foodSections.every((section) => Array.isArray(section.foods)));
});

test('route view marks exactly one tab active and falls back to routine', () => {
  const { repo } = demo();

  const routine = buildRouteView(repo, { tab: 'routine', date: '2026-12-10' });
  assert.equal(routine.tabs.filter((t) => t.active).length, 1);
  assert.equal(routine.tabs.find((t) => t.active).key, 'routine');
  assert.ok(routine.routine);

  const dashboard = buildRouteView(repo, { tab: 'dashboard', date: '2026-12-10' });
  assert.ok(dashboard.dashboard);

  const fallback = buildRouteView(repo, { tab: 'nope', date: '2026-12-10' });
  assert.equal(fallback.tab, 'nope');
  assert.ok(fallback.dashboard);
});

/* ── rendering ───────────────────────────────────────────────── */

test('app renderer outputs the shell, tabs and active view', () => {
  const { repo } = demo();
  const route = { tab: 'routine', date: '2026-12-10' };
  const view = buildRouteView(repo, route);
  const html = renderApp(view, route);

  assert.match(html, /class="appbar"/);
  assert.match(html, /data-action="toggle-menu"/);
  assert.match(html, /data-tab="routine"/);
  assert.match(html, /data-task="wake-up"/);
  assert.match(html, /width:75%/);
  assert.doesNotMatch(html, /undefined/);
  assert.doesNotMatch(html, /NaN/);
});

test('drawer opens and closes with the menu state', () => {
  const { repo } = demo();
  const route = { tab: 'routine', date: '2026-12-10' };
  const view = buildRouteView(repo, route);

  const closed = renderApp(view, route);
  assert.match(closed, /class="drawer "/);
  assert.doesNotMatch(closed, /drawer-backdrop show/);
  assert.match(closed, /aria-expanded="false"/);
  assert.match(closed, /inert/);

  const open = renderApp(view, route, { menuOpen: true });
  assert.match(open, /class="drawer open"/);
  assert.match(open, /drawer-backdrop show/);
  assert.match(open, /aria-expanded="true"/);
  assert.doesNotMatch(open, /inert/);
});

test('work and master screens render their editors', () => {
  const { repo } = demo();
  repo.saveWorkDay('2026-12-10', { planned_report: 'SAMPLE', actual_report: '' });

  const route = { tab: 'work', date: '2026-12-10' };
  const workView = buildRouteView(repo, route);

  const work = renderApp(workView, route);
  assert.match(work, /data-form="work-save"/);
  assert.match(work, /name="actual_report"/);
  assert.match(work, /data-action="work-view" data-view="week"/);
  assert.match(work, /data-action="work-view" data-view="month"/);
  assert.match(work, /name="leave"/);
  // Planned fields are read-only in the Today panel.
  assert.doesNotMatch(work, /name="planned_report"/);

  const week = renderApp(workView, route, { workView: 'week' });
  assert.match(week, /class="work-grid"/);
  assert.match(week, /work-status/);
  assert.doesNotMatch(week, /data-action="work-edit"/);

  const edit = renderApp(workView, route, { workView: 'edit' });
  assert.match(edit, /data-field="actual_report"/);
  assert.match(edit, /data-field="planned_report"/);

  const plan = renderApp(workView, route, { workView: 'plan' });
  assert.match(plan, /id="work-reports"/);
  assert.match(plan, /<select class="w-report" data-field="planned_report">/);
  assert.match(plan, /Plan · /);

  const masterRoute = { tab: 'master', date: '2026-12-10' };
  const masterView = buildRouteView(repo, masterRoute);

  const folders = renderApp(masterView, masterRoute);
  assert.match(folders, /data-action="master-open" data-folder="todo"/);
  assert.match(folders, /data-action="master-open" data-folder="food"/);
  assert.doesNotMatch(folders, /data-form="task-save"/);

  const todo = renderApp(masterView, masterRoute, { masterFolder: 'todo' });
  assert.match(todo, /data-form="task-save"/);
  assert.doesNotMatch(todo, /data-form="calendar-save"/);
  assert.match(todo, /New task/);

  const food = renderApp(masterView, masterRoute, { masterFolder: 'food' });
  assert.match(food, /data-form="food-save"/);
});

test('the notifications page shows the yes/no status', () => {
  const { repo } = demo();
  const route = { tab: 'routine', date: '2026-12-10' };
  const view = buildRouteView(repo, route);

  const yes = renderApp(view, route, { page: 'notifications', notifStatus: { ok: true, message: '12 scheduled' } });
  assert.match(yes, /page-row-value ok/);
  assert.match(yes, /12 scheduled/);

  const no = renderApp(view, route, { page: 'notifications', notifStatus: { ok: false, message: 'permission denied' } });
  assert.match(no, /page-row-value bad/);
  assert.match(no, /permission denied/);
});

test('an available update renders a popup with update and later actions', () => {
  const { repo } = demo();
  const route = { tab: 'routine', date: '2026-12-10' };
  const view = buildRouteView(repo, route);

  const plain = renderApp(view, route);
  assert.doesNotMatch(plain, /class="modal"/);
  assert.doesNotMatch(plain, /Update available/);

  const html = renderApp(view, route, {
    updateAvailable: { versionCode: 8, versionName: '1.7' },
    appVersion: '1.6'
  });
  assert.match(html, /class="modal"/);
  assert.match(html, /Update available/);
  assert.match(html, /Daily Tracker 1\.7 is ready to install/);
  assert.match(html, /You are on version 1\.6/);
  assert.match(html, /data-action="update-now"/);
  assert.match(html, /data-action="update-later"/);
  assert.doesNotMatch(html, /github/i);
});

test('the notification style page shows both previews', () => {
  const { repo } = demo();
  const route = { tab: 'routine', date: '2026-12-10' };
  const view = buildRouteView(repo, route);

  const popup = renderApp(view, route, { page: 'notifications/style' });
  assert.match(popup, /notif-preview panel/);
  assert.match(popup, /alarm-btn primary/);
  assert.doesNotMatch(popup, /anim-static/);

  const animation = renderApp(view, route, { page: 'notifications/style', notifType: 'animation' });
  assert.match(animation, /alarm-mock/);
  assert.match(animation, /anim-static/);
});

test('the app never names the source host', () => {
  const { repo } = demo();
  const route = { tab: 'routine', date: '2026-12-10' };
  const html = renderApp(buildRouteView(repo, route), route, {
    menuOpen: true,
    notifStatus: { ok: true, message: '12 scheduled' },
    updateStatus: { ok: true, message: 'v1.7 available' },
    appVersion: '1.6'
  });
  assert.doesNotMatch(html, /github/i);
});

test('renderers escape user text', () => {
  const repo = {
    entriesForDate: () => [{
      task_id: 'x',
      area: '<img src=x onerror=alert(1)>',
      head: 'H',
      status: 'YES',
      planned_time: '',
      actual_time: '',
      reason: ''
    }],
    completion: () => ({ yes: 1, no: 0, partial: 0, total: 1, pct: 100 }),
    abandon: () => null,
    streak: () => ({ current: 0, longest: 0, total: 0, days: [] })
  };

  const html = renderApp(buildRouteView(repo, { tab: 'routine', date: '2026-12-10' }), {
    tab: 'routine',
    date: '2026-12-10'
  });

  assert.doesNotMatch(html, /<img/);
  assert.match(html, /&lt;img/);
});

test('notes editor renders item controls and per-category add forms', () => {
  const { repo } = demo();
  const html = renderApp(
    buildRouteView(repo, { tab: 'notes', date: '2026-12-10' }),
    { tab: 'notes', date: '2026-12-10' }
  );

  assert.match(html, /data-action="note-toggle"/);
  assert.match(html, /data-action="note-edit"/);
  assert.match(html, /data-action="note-delete"/);
  assert.match(html, /data-form="note-add" data-category="positive"/);
  assert.match(html, /value="Morning walk"/);
});

test('demo writes mutate only the in-memory tables', () => {
  const { repo, tables } = demo();
  const before = tables.tracker_entries.length;

  repo.saveEntry('2026-12-11', 'wake-up', { status: 'YES' });
  assert.equal(repo.entriesForDate('2026-12-11').length, 1);

  repo.saveEntry('2026-12-11', 'wake-up', { status: '' });
  assert.equal(repo.entriesForDate('2026-12-11').length, 0);

  repo.abandonDay('2026-12-11', 'Travel');
  assert.equal(repo.abandon('2026-12-11').reason, 'Travel');
  assert.equal(repo.entriesForDate('2026-12-11').length, 4);
  assert.ok(tables.tracker_entries.length > before);

  repo.clearAbandon('2026-12-11');
  assert.equal(repo.abandon('2026-12-11'), null);

  const addedFood = repo.addFoodEntry({
    date: '2026-10-01',
    meal: 'Dinner',
    main_food: 'Roti',
    calories: 200,
    protein: 6
  });
  assert.equal(repo.foodEntries('2026-10-01').length, 3);
  assert.equal(addedFood.id, 'fe_2026-10-01_2');

  repo.deleteFoodEntry(addedFood.id);
  assert.equal(repo.foodEntries('2026-10-01').length, 2);

  const countdown = repo.saveCountdown({ title: 'Demo', deadline: '2027-01-01' });
  assert.equal(repo.countdowns().length, 3);
  repo.setCountdownStatus(countdown.id, 'done');
  assert.equal(repo.countdowns().find((c) => c.id === countdown.id).status, 'done');
  repo.deleteCountdown(countdown.id);
  assert.equal(repo.countdowns().length, 2);

  const reminder = repo.saveCalendarItem({ title: 'Demo reminder', date: '2027-01-01' });
  assert.equal(repo.calendarItems().length, 3);
  repo.deleteCalendarItem(reminder.id);
  assert.equal(repo.calendarItems().length, 2);

  const aim = repo.saveAim({ title: 'Demo aim', start_date: '2026-12-10' });
  const aimEntry = repo.addAimEntry({ aim_id: aim.id, date: '2026-12-10', text: 'step' });
  assert.equal(repo.aimEntries(aim.id).length, 1);
  repo.deleteAimEntry(aimEntry.id);
  assert.equal(repo.aimEntries(aim.id).length, 0);
  repo.deleteAim(aim.id);
  assert.equal(repo.aims().length, 2);

  repo.saveTask({ id: 'new-task', area: 'New task' });
  assert.equal(repo.task('new-task').area, 'New task');

  repo.saveWorkDay('2026-12-11', { actual_report: 'X' });
  assert.equal(repo.workDay('2026-12-11').actual_report, 'X');
});

test('abandon and health controls render for each state', () => {
  const { repo } = demo();

  const open = renderApp(
    buildRouteView(repo, { tab: 'routine', date: '2026-12-10' }),
    { tab: 'routine', date: '2026-12-10' }
  );
  assert.match(open, /data-form="abandon"/);
  assert.match(open, /data-action="cycle-status"/);

  const abandoned = renderApp(
    buildRouteView(repo, { tab: 'routine', date: '2026-12-09' }),
    { tab: 'routine', date: '2026-12-09' }
  );
  assert.match(abandoned, /data-action="clear-abandon"/);
  assert.match(abandoned, /Sick day/);

  const health = renderApp(
    buildRouteView(repo, { tab: 'health', date: '2026-12-10' }),
    { tab: 'health', date: '2026-12-10' }
  );
  assert.match(health, /data-action="health-slot"/);
  assert.match(health, /data-key="water"/);
  assert.match(health, /data-key="break_count"/);
  assert.doesNotMatch(health, /health-inc/);

  const countdown = renderApp(
    buildRouteView(repo, { tab: 'countdown', date: '2026-12-10' }),
    { tab: 'countdown', date: '2026-12-10' }
  );
  assert.match(countdown, /data-form="countdown-save"/);
  assert.match(countdown, /data-action="countdown-delete"/);
  assert.match(countdown, /data-action="countdown-status"/);

  const reminders = renderApp(
    buildRouteView(repo, { tab: 'rem', date: '2026-12-10' }),
    { tab: 'rem', date: '2026-12-10' }
  );
  assert.match(reminders, /data-form="calendar-save"/);
  assert.match(reminders, /data-action="calendar-delete"/);

  const aims = renderApp(
    buildRouteView(repo, { tab: 'transform', date: '2026-12-10' }),
    { tab: 'transform', date: '2026-12-10' }
  );
  assert.match(aims, /data-form="aim-save"/);
  assert.match(aims, /data-form="aim-entry-add"/);
  assert.match(aims, /data-action="aim-delete"/);
  assert.match(aims, /data-action="aim-entry-delete"/);
});

test('onboarding renders name, theme and accent choices', () => {
  const html = renderOnboarding({
    profile: { name: 'Madhan', accent: 'green', done: false },
    theme: 'dark'
  });

  assert.match(html, /id="onboarding-name"/);
  assert.match(html, /value="Madhan"/);
  assert.match(html, /data-action="onboarding-theme" data-theme="light"/);
  assert.match(html, /data-action="onboarding-accent" data-accent="green"/);
  assert.match(html, /data-action="onboarding-finish"/);

  const gated = renderOnboarding({ profile: { done: false } });
  assert.match(gated, /google-signin"\s+disabled/);
  assert.match(gated, /OAuth client is configured/);

  const enabled = renderOnboarding({ profile: { done: false }, googleAvailable: true });
  assert.doesNotMatch(enabled, /google-signin"\s+disabled/);
  assert.doesNotMatch(enabled, /OAuth client is configured/);
});

test('the drawer title carries the user name', () => {
  const { repo } = demo();
  const route = { tab: 'dashboard', date: '2026-12-10' };
  const view = buildRouteView(repo, route);

  const named = renderApp(view, route, { userName: 'Suresh' });
  assert.match(named, /SURESH'S DAILY TRACKER/);

  const anonymous = renderApp(view, route, {});
  assert.match(anonymous, /DAILY TRACKER/);
});

test('the heat map does not follow the selected date', () => {
  const { repo } = demo();
  const current = buildDashboardView(repo, '2026-12-16');
  const old = buildDashboardView(repo, '2020-01-05');

  assert.equal(old.month.key, current.month.key, 'always the current month');
  assert.equal(old.month.days.filter((day) => day.future).length, current.month.days.filter((day) => day.future).length);
});

test('the drawer has profile, notifications and settings sections', () => {
  const { repo } = demo();
  const route = { tab: 'dashboard', date: '2026-12-16' };
  const view = buildRouteView(repo, route);
  const html = renderApp(view, route, { userName: 'Madhan', cloudEmail: '' });

  assert.match(html, /data-action="open-page" data-page="profile"/);
  assert.match(html, /data-action="open-page" data-page="notifications"/);
  assert.match(html, /data-action="open-page" data-page="settings"/);

  // Each entry opens a full screen with drill-down rows.
  const profile = renderApp(view, route, { page: 'profile', userName: 'Madhan' });
  assert.match(profile, /class="page-title">Profile/);
  assert.match(profile, /data-page="profile\/name"/);
  assert.match(profile, /data-page="profile\/google"/);
  assert.match(profile, /data-page="profile\/theme"/);
  assert.match(profile, /data-page="profile\/accent"/);

  const name = renderApp(view, route, { page: 'profile/name', userName: 'Madhan' });
  assert.match(name, /data-form="profile-save"/);

  const accent = renderApp(view, route, { page: 'profile/accent', accent: 'green' });
  assert.match(accent, /data-action="accent-choice" data-accent="green"/);

  const theme = renderApp(view, route, { page: 'profile/theme', theme: 'light' });
  assert.match(theme, /data-action="theme-choice" data-theme="dark"/);

  const backup = renderApp(view, route, { page: 'settings/backup' });
  assert.match(backup, /data-action="backup-save"/);
});

test('the drawer offers the help tutorial and it covers every screen', () => {
  const { repo } = demo();
  const route = { tab: 'dashboard', date: '2026-12-16' };
  const view = buildRouteView(repo, route);

  const drawer = renderApp(view, route, {});
  assert.match(drawer, /data-action="open-page" data-page="help"/);

  const help = renderApp(view, route, { page: 'help' });
  assert.match(help, /class="page-title">Help \/ Tutorial/);
  assert.match(help, /data-action="page-back"/);
  assert.match(help, /class="tutorial-step"/);
  assert.match(help, /data-action="tour-start"/);

  for (const label of [
    'To Do', 'Health', 'Workout', 'Food', 'Notes', 'Reminders',
    'Countdown', 'Aims', 'Work', 'Master data', 'Notifications', 'Backup'
  ]) {
    assert.match(help, new RegExp(label), `${label} is covered`);
  }
});

test('the guided tour renders one step with its controls', () => {
  const { repo } = demo();
  const route = { tab: 'routine', date: '2026-12-10' };
  const view = buildRouteView(repo, route);

  assert.doesNotMatch(renderApp(view, route, {}), /tour-card/);

  const first = renderApp(view, route, { tour: tourStep(0) });
  assert.match(first, /class="tour-card"/);
  assert.match(first, /class="tour-spotlight"/);
  assert.match(first, /Step 1 of/);
  assert.match(first, /data-action="tour-next"/);
  assert.match(first, /data-action="tour-skip"/);
  assert.doesNotMatch(first, /data-action="tour-back"/);

  const second = renderApp(view, route, { tour: tourStep(1) });
  assert.match(second, /data-action="tour-back"/);
});

test('the animation overlay is gone', () => {
  const { repo } = demo();
  const route = { tab: 'notifications', date: '2026-12-16' };
  const view = buildRouteView(repo, route);

  const html = renderApp(view, route, { page: 'notifications' });
  assert.doesNotMatch(html, /animation-test/);
  assert.doesNotMatch(html, /test-animation/);
});
