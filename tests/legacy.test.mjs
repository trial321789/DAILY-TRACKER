import test from 'node:test';
import assert from 'node:assert/strict';

import { createLegacyApi } from '../src/data/legacy-api.js';
import { createLegacyRepository } from '../src/ui/legacy-repository.js';
import { buildRoutineView } from '../src/ui/view-model.js';

const API_URL = 'https://example.test/exec';

/* ── fake fetch ────────────────────────────────────────────────── */

function respond(spec) {
  const value = spec === undefined ? { status: 'success' } : spec;
  const text = value.text ?? JSON.stringify(value.json ?? value);
  return {
    ok: value.ok ?? true,
    status: value.status ?? 200,
    text: async () => text
  };
}

/** responses: action -> payload | {ok:false} | {text:"..."} | Error */
function fakeFetch(responses) {
  const calls = [];
  const impl = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ url, init, body });
    const spec = responses[body.action];
    if (spec instanceof Error) throw spec;
    if (typeof spec === 'function') return respond(spec(body));
    return respond(spec);
  };
  impl.calls = calls;
  return impl;
}

/* ── legacy API transport ─────────────────────────────────────── */

test('post sends the legacy envelope and parses JSON', async () => {
  const fetchImpl = fakeFetch({ load: { status: 'success', date: '10-Dec-2026' } });
  const api = createLegacyApi({ url: API_URL, fetchImpl });

  const result = await api.load('2026-12-10');

  assert.equal(result.status, 'success');
  assert.equal(fetchImpl.calls.length, 1);

  const [{ url, init, body }] = fetchImpl.calls;
  assert.equal(url, API_URL);
  assert.equal(init.method, 'POST');
  assert.equal(init.headers['Content-Type'], 'text/plain;charset=utf-8');
  assert.deepEqual(body, { action: 'load', date: '10-Dec-2026', data: {} });
});

test('an empty date is sent as an empty string', async () => {
  const fetchImpl = fakeFetch({ 'countdown-load': { status: 'success', items: [] } });
  const api = createLegacyApi({ url: API_URL, fetchImpl });

  await api.countdownLoad('');
  assert.equal(fetchImpl.calls[0].body.date, '');
});

test('action helpers map to the documented actions and payloads', async () => {
  const fetchImpl = fakeFetch({});
  const api = createLegacyApi({ url: API_URL, fetchImpl });

  await api.saveTracker('2026-12-10', [{ area: 'Wake up', status: 'YES' }]);
  await api.saveHealthHabits('2026-12-10', { water: 3 });
  await api.saveNotes('2026-12-10', { positive: [] });
  await api.abandonDay('2026-12-10', 'Sick');
  await api.streakLoad('2026-12-10');
  await api.workPlanLoad('2026-12-10', 2026, 11);
  await api.countdownSave('2026-12-10', { title: 'Exam' });

  assert.deepEqual(
    fetchImpl.calls.map((call) => call.body.action),
    ['save-tracker', 'save-health-habits', 'save-notes', 'abandon-day', 'streak-load', 'work-plan-load', 'countdown-save']
  );
  assert.deepEqual(fetchImpl.calls[0].body.data, { submissions: [{ area: 'Wake up', status: 'YES' }] });
  assert.deepEqual(fetchImpl.calls[3].body.data, { reason: 'Sick' });
  assert.deepEqual(fetchImpl.calls[5].body.data, { year: 2026, month: 11 });
});

test('API errors, HTTP errors and non-JSON bodies throw clear errors', async () => {
  const errorApi = createLegacyApi({
    url: API_URL,
    fetchImpl: fakeFetch({ load: { status: 'error', message: 'sheet missing' } })
  });
  await assert.rejects(() => errorApi.load('2026-12-10'), /sheet missing/);

  const httpApi = createLegacyApi({
    url: API_URL,
    fetchImpl: fakeFetch({ load: { ok: false, status: 502, text: 'bad gateway' } })
  });
  await assert.rejects(() => httpApi.load('2026-12-10'), /HTTP 502/);

  const htmlApi = createLegacyApi({
    url: API_URL,
    fetchImpl: fakeFetch({ load: { text: '<html>Sign in</html>' } })
  });
  await assert.rejects(() => htmlApi.load('2026-12-10'), /non-JSON response/);
});

/* ── legacy repository mapping ───────────────────────────────── */

const LEGACY = {
  load: {
    status: 'success',
    date: '10-Dec-2026',
    tasks: [
      { id: 'wake-up', head: 'Morning', subCategory: '', area: 'Wake up', plannedTime: '05:30 – 06:00', reference: '' },
      { id: 'bath', head: 'Morning', subCategory: '', area: 'Bath', plannedTime: '06:00 – 06:15', reference: '' },
      { id: 'walk', head: 'Health', subCategory: '', area: 'Walk', plannedTime: '18:00 – 18:30', reference: '' }
    ],
    submissions: [
      { area: 'Wake up', status: 'YES', plannedTime: '05:30 – 06:00', actualTime: '05:40 – 06:00', reason: '' },
      { area: 'Bath', status: 'NO', plannedTime: '06:00 – 06:15', actualTime: '', reason: 'late' }
    ],
    foodLog: [
      { meal: 'Breakfast', slot: 'main', mainFood: 'Idli', mainQty: 2, calories: 300, protein: 8 }
    ],
    foodDb: {
      Idli: { mealType: 'Breakfast', category: 'Main', calories: 150, protein: 4, defaultQty: 2, isDefault: true },
      Sambar: { mealType: 'Lunch,Dinner', category: 'Gravy', subCategory: 'Kolambu', calories: 120, protein: 5, defaultQty: 1, isDefault: true }
    },
    workoutBurn: 120,
    healthHabits: {
      hasRow: true,
      water: { count: 3, target: 12 },
      break: { count: 4, target: 15 },
      hair: { count: 1, target: 2 },
      face: { count: 1, target: 2 },
      teeth: { count: 2, target: 2 },
      watch: { cyclingM: 0, cyclingE: 0, skipping: 0, steps: 5000 }
    },
    notes: {
      positive: [
        { id: 'n1', text: 'walk', status: 'done' },
        { id: 'n2', text: 'read', status: 'pending' }
      ],
      improve: [],
      common: [],
      learned: [],
      office: []
    },
    calendarItems: [
      { id: 'cal_1', type: 'birthday', date: '01-Oct-2026', time: '09.00', month: 10, day: 1, title: 'Alice', remindMin: 1440, status: '', lastYear: 2025, eventId: 'evt_1' }
    ],
    abandoned: true,
    abandonReason: 'Sick day'
  },
  'streak-load': {
    status: 'success',
    days: [{ date: '2026-12-10', on: true }],
    current: 1,
    longest: 1,
    total: 1,
    today: true
  },
  'countdown-load': {
    status: 'success',
    items: [{ id: 'c1', emoji: '📝', title: 'Exam', deadline: '20-Dec-2026', status: 'active' }]
  },
  'countdown-save': { status: 'success' },
  'countdown-delete': { status: 'success' },
  'countdown-status': { status: 'success' },
  'aim-load': {
    status: 'success',
    aims: [{ id: 'a1', emoji: '🎯', title: 'Exam', notes: 'pass', startDate: '01-Dec-2026', deadline: '20-Dec-2026' }],
    entries: { a1: [{ id: 'ae1', aimId: 'a1', date: '05-Dec-2026', type: 'step', text: 'chapter 1' }] }
  },
  'time-skips-load': {
    status: 'success',
    items: [{ id: 's1', date: '10-Dec-2026', from: '09.00', to: '10.30', title: 'Meeting', notes: '' }]
  },
  'abandon-day': { status: 'success' },
  'unabandon-day': { status: 'success' },
  'save-tracker': { status: 'success' },
  'save-health-habits': { status: 'success', water: 6 },
  'save-notes': { status: 'success' },
  'save-calendar-items': { status: 'success' },
  'aim-save': { status: 'success' },
  'aim-delete': { status: 'success' },
  'aim-entry-add': { status: 'success' },
  'aim-entry-delete': { status: 'success' }
};

async function live() {
  const fetchImpl = fakeFetch(structuredClone(LEGACY));
  const api = createLegacyApi({ url: API_URL, fetchImpl });
  const repo = createLegacyRepository(api);
  await repo.refresh('2026-12-10');
  await repo.refreshAux();
  return { repo, fetchImpl };
}

test('legacy load maps to the repository read interface', async () => {
  const { repo } = await live();

  const tasks = repo.tasks();
  assert.deepEqual(tasks.map((t) => t.id), ['wake-up', 'bath', 'walk']);
  assert.equal(tasks[0].planned_time, '05:30 – 06:00');

  // A task with no submission still appears in the routine, blank.
  const routine = buildRoutineView(repo, '2026-12-10');
  const walk = routine.sections
    .flatMap((section) => section.tasks)
    .find((task) => task.area === 'Walk');
  assert.deepEqual([walk.area, walk.status, walk.statusLabel], ['Walk', '', 'Not set']);

  const entries = repo.entriesForDate('2026-12-10');
  assert.equal(entries.length, 2);
  assert.equal(entries[0].area, 'Wake up');
  assert.equal(entries[0].actual_time, '05:40 – 06:00');
  assert.equal(entries[1].reason, 'late');

  assert.deepEqual(repo.completion('2026-12-10'), {
    yes: 1, no: 1, partial: 0, total: 2, pct: 50
  });
  assert.equal(repo.completionByHead('2026-12-10').Morning.pct, 50);

  assert.equal(repo.abandon('2026-12-10').reason, 'Sick day');
  assert.equal(repo.abandon('2026-12-09'), null);

  const health = repo.health('2026-12-10');
  assert.equal(health.water, 3);
  assert.equal(health.water_target, 12);
  assert.equal(health.steps, 5000);

  assert.equal(repo.notes('2026-12-10').positive.length, 2);
  assert.deepEqual(repo.notesProgress('2026-12-10').positive, { total: 2, done: 1, pct: 50 });

  assert.equal(repo.streak().current, 1);

  const food = repo.foodEntries('2026-12-10');
  assert.equal(food.length, 1);
  assert.equal(food[0].main_food, 'Idli');

  assert.deepEqual(
    repo.foods().map((f) => [f.name, f.meal_types, f.category, f.calories]),
    [
      ['Idli', 'Breakfast', 'Main', 150],
      ['Sambar', 'Lunch,Dinner', 'Gravy', 120]
    ]
  );

  const nutrition = repo.nutrition('2026-12-10');
  assert.equal(nutrition.food_consumed, 300);
  assert.equal(nutrition.workout_burn, 120);
  assert.equal(nutrition.watch_burn, 200);
  assert.equal(nutrition.total_deficit, 2320);

  const calendar = repo.calendarItems();
  assert.equal(calendar[0].date, '2026-10-01');
  assert.equal(calendar[0].time, '09:00');
  assert.equal(calendar[0].last_year, 2025);

  assert.equal(repo.countdowns()[0].deadline, '2026-12-20');
  const aim = repo.aims()[0];
  assert.equal(aim.countdown_title, 'Exam');
  assert.equal(aim.countdown_deadline, '2026-12-20');
  assert.equal(repo.aimEntries('a1')[0].date, '2026-12-05');

  assert.equal(repo.timeSkips('2026-12-10')[0].from_time, '09:00');
});

test('legacy writes send the full legacy payloads', async () => {
  const { repo, fetchImpl } = await live();

  await repo.saveEntry('2026-12-10', 'wake-up', { status: 'PARTIAL' });
  const trackerCall = fetchImpl.calls.find((c) => c.body.action === 'save-tracker');
  assert.deepEqual(trackerCall.body.data.submissions, [
    { area: 'Wake up', status: 'PARTIAL', plannedTime: '05:30 – 06:00', actualTime: '05:40 – 06:00', reason: '' },
    { area: 'Bath', status: 'NO', plannedTime: '06:00 – 06:15', actualTime: '', reason: 'late' }
  ]);
  assert.equal(repo.entriesForDate('2026-12-10')[0].status, 'PARTIAL');

  await repo.saveHealth('2026-12-10', { water: 6 });
  const healthCall = fetchImpl.calls.find((c) => c.body.action === 'save-health-habits');
  assert.equal(healthCall.body.data.water, 6);
  assert.equal(healthCall.body.data.break, 4);
  assert.equal(healthCall.body.data.watch.steps, 5000);

  await repo.saveNotes('2026-12-10', 'positive', [
    { text: 'walk', status: 'done' },
    { text: 'read', status: 'done' }
  ]);
  const notesCall = fetchImpl.calls.find((c) => c.body.action === 'save-notes');
  assert.equal(notesCall.body.data.notes.positive.length, 2);
  assert.equal(notesCall.body.data.notes.positive[1].status, 'done');

  await repo.abandonDay('2026-12-10', 'Travel');
  const abandonCall = fetchImpl.calls.find((c) => c.body.action === 'abandon-day');
  assert.equal(abandonCall.body.data.reason, 'Travel');
  // abandonDay refreshes afterwards
  assert.ok(fetchImpl.calls.filter((c) => c.body.action === 'load').length >= 2);

  await repo.addFoodEntry({
    date: '2026-12-10',
    meal: 'Breakfast',
    slot: 'main',
    main_food: 'Idli',
    main_qty: 2,
    calories: 300,
    protein: 8
  });
  const foodCalls = fetchImpl.calls.filter((c) => c.body.action === 'save-food');
  assert.equal(foodCalls.length, 1);
  assert.equal(foodCalls[0].body.data.entries.length, 2, 'the whole day is sent');
  assert.equal(foodCalls[0].body.data.entries[0].mainFood, 'Idli');
  assert.equal(foodCalls[0].body.data.entries[1].mainFood, 'Idli');

  await repo.deleteFoodEntry('fe_2026-12-10_0');
  const afterDelete = fetchImpl.calls.filter((c) => c.body.action === 'save-food').at(-1);
  assert.equal(afterDelete.body.data.entries.length, 1);

  await repo.saveCountdown({ title: 'New one', deadline: '2027-03-01', notes: 'note' });
  const countdownSave = fetchImpl.calls.find((c) => c.body.action === 'countdown-save');
  assert.deepEqual(countdownSave.body.data, {
    title: 'New one',
    deadline: '01-Mar-2027',
    notes: 'note'
  });
  assert.ok(fetchImpl.calls.filter((c) => c.body.action === 'countdown-load').length >= 2);

  await repo.setCountdownStatus('c1', 'done');
  assert.deepEqual(
    fetchImpl.calls.find((c) => c.body.action === 'countdown-status').body.data,
    { id: 'c1', status: 'done' }
  );

  await repo.deleteCountdown('c1');
  assert.deepEqual(
    fetchImpl.calls.find((c) => c.body.action === 'countdown-delete').body.data,
    { id: 'c1' }
  );

  await repo.saveCalendarItem({ id: 'cal_1', title: 'Alice edited', date: '2026-10-01', time: '09:00' });
  const calendarSave = fetchImpl.calls.find((c) => c.body.action === 'save-calendar-items');
  assert.equal(calendarSave.body.data.items.length, 1, 'the whole list is sent');
  assert.equal(calendarSave.body.data.items[0].title, 'Alice edited');
  assert.equal(calendarSave.body.data.items[0].date, '01-Oct-2026');
  assert.equal(calendarSave.body.data.items[0].time, '09.00');
  assert.equal(calendarSave.body.data.items[0].month, 10, 'unspecified fields survive');

  await repo.deleteCalendarItem('cal_1');
  const calendarCalls = fetchImpl.calls.filter((c) => c.body.action === 'save-calendar-items');
  assert.equal(calendarCalls.at(-1).body.data.items.length, 0);

  await repo.saveAim({ title: 'New aim', notes: 'note', start_date: '2027-01-01' });
  const aimSave = fetchImpl.calls.find((c) => c.body.action === 'aim-save');
  assert.deepEqual(aimSave.body.data, {
    emoji: '🎯',
    title: 'New aim',
    notes: 'note',
    startDate: '01-Jan-2027'
  });
  assert.ok(fetchImpl.calls.filter((c) => c.body.action === 'aim-load').length >= 2);
  assert.ok(fetchImpl.calls.filter((c) => c.body.action === 'countdown-load').length >= 2);

  await repo.addAimEntry({ aim_id: 'a1', date: '2026-12-08', type: 'note', text: 'hello' });
  assert.deepEqual(
    fetchImpl.calls.find((c) => c.body.action === 'aim-entry-add').body.data,
    { aimId: 'a1', date: '08-Dec-2026', type: 'note', text: 'hello' }
  );

  await repo.deleteAimEntry('ae1');
  assert.deepEqual(
    fetchImpl.calls.find((c) => c.body.action === 'aim-entry-delete').body.data,
    { id: 'ae1' }
  );

  await repo.deleteAim('a1');
  assert.deepEqual(
    fetchImpl.calls.find((c) => c.body.action === 'aim-delete').body.data,
    { id: 'a1' }
  );
});

test('legacy reads for another date return empty, not stale data', async () => {
  const { repo } = await live();

  assert.deepEqual(repo.entriesForDate('2026-12-09'), []);
  assert.deepEqual(repo.foodEntries('2026-12-09'), []);
  assert.equal(repo.nutrition('2026-12-09'), null);
  assert.equal(repo.abandon('2026-12-09'), null);
  assert.equal(repo.health('2026-12-09').water, 0);
  assert.deepEqual(repo.notes('2026-12-09').positive, []);
});
