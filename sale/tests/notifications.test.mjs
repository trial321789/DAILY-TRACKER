import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildNotificationPlan,
  buildReminderAlarmPlan,
  buildHealthNudgePlan,
  syncReminderAlarms,
  syncNotifications,
  notificationActionPatch,
  cleanupAt,
  NIGHTLY_ID,
  NOTIFICATION_TIMES,
  CANCEL_AFTER_MINUTES,
  SHORT_CANCEL_MINUTES,
  LEAD_MINUTES
} from '../src/notifications.js';

// Local time on purpose: the plan works in device time.
const NOW = new Date(2026, 11, 10, 12, 0, 0);

const tables = {
  calendar_items: [
    { id: 'cal_1', type: 'reminder', title: 'Meeting', date: '2026-12-20', time: '18:30', remind_min: 15, notes: 'Office' },
    { id: 'cal_2', type: 'birthday', title: 'Old', date: '2020-01-01', time: '' },
    { id: 'cal_3', type: 'anniversary', title: 'Years', month: 12, day: 31, time: '10:00', remind_min: 0 }
  ],
  countdowns: [
    { id: 'c1', title: 'Exam', deadline: '2026-12-15', status: '', notes: '' },
    { id: 'c2', title: 'Done', deadline: '2026-12-16', status: 'done' }
  ],
  work_days: [
    { id: 'w1', date: '2026-12-12', planned_report: 'SAMPLE', planned_occurrence: '2', actual_report: '', skipped: 0 },
    { id: 'w2', date: '2026-12-13', planned_report: 'MEETING', planned_occurrence: '1', actual_report: 'done', skipped: 0 },
    { id: 'w3', date: '2020-01-01', planned_report: 'OLD', actual_report: '', skipped: 0 }
  ]
};

const plan = buildNotificationPlan(tables, NOW);
const find = (predicate) => plan.find(predicate);

const alarmPlan = buildReminderAlarmPlan(tables, NOW);
const findAlarm = (predicate) => alarmPlan.find(predicate);

/** Clock of an event minus the notification lead. */
const before = (hour, minute) => {
  const date = new Date(2026, 0, 1, hour, minute - LEAD_MINUTES, 0, 0);
  return { hours: date.getHours(), minutes: date.getMinutes() };
};

test('plan is sorted, capped and has unique ids', () => {
  assert.ok(plan.length > 0 && plan.length <= 200);
  for (let i = 1; i < plan.length; i++) {
    assert.ok(plan[i - 1].schedule.at <= plan[i].schedule.at);
  }
  assert.equal(new Set(plan.map((p) => p.id)).size, plan.length);
});

test('nightly check-in is a one-shot alarm for each coming day', () => {
  const nightly = plan.filter((p) => p.extra.type === 'nightly');
  const expected = before(NOTIFICATION_TIMES.nightly.hour, NOTIFICATION_TIMES.nightly.minute);
  assert.equal(nightly.length, 7);
  assert.equal(nightly[0].schedule.at.getHours(), expected.hours);
  assert.equal(nightly[0].schedule.at.getMinutes(), expected.minutes);
  assert.equal(nightly[0].schedule.every, undefined, 'never repeating');

  // Rescheduling a minute later must not push the alarm a day forward.
  const later = buildNotificationPlan(tables, new Date(NOW.getTime() + 60000));
  const laterNightly = later.find((p) => p.extra.type === 'nightly');
  assert.equal(laterNightly.schedule.at.getTime(), nightly[0].schedule.at.getTime());
});

test('water and break ring the popup two minutes early, with the time shown', () => {
  const water = alarmPlan.filter((p) => p.type === 'water');
  const breaks = alarmPlan.filter((p) => p.type === 'break');

  assert.ok(water.length > 0);
  assert.equal(water.length, breaks.length);
  assert.equal(new Set([...water, ...breaks].map((p) => p.id)).size, water.length + breaks.length);

  const first = water[0];
  // NOW is 12:00, so the first surviving slot is 13:00, nudged at 12:58.
  assert.match(first.body, /^\d{1,2}:\d\d [AP]M · Drink water/);
  assert.equal(first.at.getMinutes(), 60 - LEAD_MINUTES);

  const firstBreak = breaks[0];
  assert.match(firstBreak.title, /Break/);
  // The break that shares water's slot is pushed 5 minutes later so the
  // two on-screen popups never replace each other.
  assert.match(firstBreak.body, /^\d{1,2}:\d\d [AP]M · Take a 5 minute break/);

  // They are no longer posted as plain notifications.
  assert.equal(plan.filter((p) => p.extra.type === 'water').length, 0);
  assert.equal(plan.filter((p) => p.extra.type === 'break').length, 0);
});

test('the popup style moves health nudges from the alarm into notifications', () => {
  const popupPlan = buildNotificationPlan(tables, NOW, { healthStyle: 'popup' });
  const popupAlarms = buildReminderAlarmPlan(tables, NOW, { healthStyle: 'popup' });

  // Calendar reminders still ring the full-screen alarm.
  assert.ok(popupAlarms.find((p) => p.type === 'reminder'));
  // Health nudges no longer do.
  assert.equal(popupAlarms.filter((p) => p.type === 'water' || p.type === 'break').length, 0);

  const water = popupPlan.filter((p) => p.extra.type === 'water');
  const breaks = popupPlan.filter((p) => p.extra.type === 'break');
  assert.ok(water.length > 0);
  assert.equal(water.length, breaks.length);

  // Numeric ids in the health popup range, with the day for the action patch.
  const healthIds = [...water, ...breaks].map((p) => p.id);
  assert.equal(new Set(healthIds).size, healthIds.length);
  assert.ok(healthIds.every((id) => Number.isInteger(id) && id >= 5000 && id < 6000));
  assert.ok(water.every((p) => /^\d{4}-\d{2}-\d{2}$/.test(p.extra.date)));
  assert.match(water[0].body, /^\d{1,2}:\d\d [AP]M · Drink water/);

  // The animation style keeps the old split (tested above).
  assert.equal(buildNotificationPlan(tables, NOW, { healthStyle: 'animation' })
    .filter((p) => p.extra.type === 'water').length, 0);
});

test('health nudges keep a 5 minute cushion between each other', () => {
  const dense = {
    ...tables,
    settings: [{
      key: 'health.windows',
      value: JSON.stringify({
        water: { start: 9, end: 12, interval: 5 },
        break_count: { start: 9, end: 12, interval: 5 }
      })
    }]
  };

  const nudges = buildHealthNudgePlan(dense, NOW);
  assert.ok(nudges.length > 4);

  for (let i = 1; i < nudges.length; i++) {
    assert.ok(
      nudges[i].at - nudges[i - 1].at >= SHORT_CANCEL_MINUTES * 60000,
      `nudge ${i} is too close to the previous one`
    );
  }

  // A pushed nudge shows its real time, not the slot it came from.
  assert.ok(nudges.some((n) => ![0, 5].includes(n.eventAt.getMinutes())));
});

test('visible tasks become notifications at their planned time', () => {
  const iso = `${NOW.getFullYear()}-${String(NOW.getMonth() + 1).padStart(2, '0')}-${String(NOW.getDate()).padStart(2, '0')}`;
  const taskTables = {
    ...tables,
    tasks: [
      { id: 't1', area: 'Future task', head: 'MORNING', planned_time: '2:00 PM – 3:00 PM', alternate_days: '', archived: 0, sort_order: 0 },
      { id: 't2', area: 'Already done', head: 'WORK', planned_time: '10:00 AM – 11:00 AM', alternate_days: '', archived: 0, sort_order: 1 }
    ],
    tracker_entries: [{ date: iso, task_id: 't2', status: 'YES' }]
  };

  const result = buildNotificationPlan(taskTables, NOW);
  const future = result.find(
    (p) => p.extra.type === 'task' && p.extra.id === 't1' && p.extra.date === iso
  );
  assert.ok(future);
  const planned = before(14, 0);
  assert.equal(future.schedule.at.getHours(), planned.hours);
  assert.equal(future.schedule.at.getMinutes(), planned.minutes);

  // Done today, so no alarm today (tomorrow still gets one).
  assert.equal(
    result.find((p) => p.extra.type === 'task' && p.extra.id === 't2' && p.extra.date === iso),
    undefined
  );
  assert.ok(result.find((p) => p.extra.type === 'task' && p.extra.id === 't2'));
});

test('calendar reminders ring the alarm at time minus remind_min and skip the past', () => {
  const meeting = findAlarm((p) => p.id.startsWith('cal_1-'));
  assert.ok(meeting);
  assert.match(meeting.title, /Meeting/);
  assert.equal(meeting.at.getFullYear(), 2026);
  assert.equal(meeting.at.getMonth(), 11);
  assert.equal(meeting.at.getDate(), 20);
  const meetingAt = before(18, 15);
  assert.equal(meeting.at.getHours(), meetingAt.hours);
  assert.equal(meeting.at.getMinutes(), meetingAt.minutes);

  assert.equal(findAlarm((p) => p.id.startsWith('cal_2')), undefined);
  // Reminders are alarms now, not plain notifications.
  assert.equal(find((p) => p.extra.type === 'calendar'), undefined);
});

test('yearly items resolve to the next occurrence', () => {
  const years = findAlarm((p) => p.id.startsWith('cal_3-'));
  assert.ok(years);
  assert.equal(years.at.getFullYear(), 2026);
  assert.equal(years.at.getMonth(), 11);
  assert.equal(years.at.getDate(), 31);
  assert.equal(years.at.getHours(), before(10, 0).hours);
});

test('countdowns nudge on the deadline and completed ones stay quiet', () => {
  const exam = find((p) => p.extra.id === 'c1');
  assert.ok(exam);
  assert.equal(exam.schedule.at.getDate(), 15);
  assert.equal(
    exam.schedule.at.getHours(),
    before(NOTIFICATION_TIMES.countdown.hour, NOTIFICATION_TIMES.countdown.minute).hours
  );
  assert.match(exam.body, /5 days left/);

  assert.equal(find((p) => p.extra.id === 'c2'), undefined);
});

test('work days get a morning plan and an evening report reminder', () => {
  const morning = find((p) => p.extra.id === 'w1' && p.title.includes('work plan'));
  assert.ok(morning);
  assert.equal(morning.schedule.at.getDate(), 12);
  assert.equal(
    morning.schedule.at.getHours(),
    before(NOTIFICATION_TIMES.workMorning.hour, NOTIFICATION_TIMES.workMorning.minute).hours
  );
  assert.match(morning.body, /SAMPLE ×2/);

  const evening = find((p) => p.extra.id === 'w1' && p.title.includes('work report'));
  assert.ok(evening);
  assert.equal(
    evening.schedule.at.getHours(),
    before(NOTIFICATION_TIMES.workEvening.hour, NOTIFICATION_TIMES.workEvening.minute).hours
  );

  // w2 already has the actual report, so no evening nudge; w3 is in the past.
  assert.ok(find((p) => p.extra.id === 'w2' && p.title.includes('work plan')));
  assert.equal(find((p) => p.extra.id === 'w2' && p.title.includes('work report')), undefined);
  assert.equal(find((p) => p.extra.id === 'w3'), undefined);
});

test('sync is a no-op outside the native app', async () => {
  assert.deepEqual(await syncNotifications(tables, NOW), { skipped: 'not-native' });
});

test('a failed alarm schedule is not logged and is retried', async () => {
  const storage = new Map();
  const previousStorage = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (key) => (storage.has(key) ? storage.get(key) : null),
    setItem: (key, value) => storage.set(key, String(value))
  };

  try {
    let failing = true;
    const calls = [];
    const Alarm = {
      schedule: async (entry) => {
        calls.push(['schedule', entry.id]);
        if (failing && entry.id === 'b') throw new Error('boom');
      },
      cancel: async (entry) => { calls.push(['cancel', entry.id]); }
    };
    const alarms = ['a', 'b', 'c'].map((id, index) => ({
      id,
      at: new Date(NOW.getTime() + (index + 1) * 60000),
      title: id,
      body: ''
    }));

    await syncReminderAlarms(alarms, Alarm);
    assert.deepEqual(
      Object.keys(JSON.parse(storage.get('lifeos.alarm.ids'))).sort(),
      ['a', 'c'],
      'the failed one is left out of the log'
    );

    failing = false;
    await syncReminderAlarms(alarms, Alarm);
    assert.deepEqual(
      Object.keys(JSON.parse(storage.get('lifeos.alarm.ids'))).sort(),
      ['a', 'b', 'c']
    );
    assert.equal(calls.filter(([kind, id]) => kind === 'schedule' && id === 'b').length, 2,
      'only the failed alarm is scheduled again');
    assert.equal(calls.filter(([kind, id]) => kind === 'schedule' && id === 'a').length, 1);
  } finally {
    if (previousStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previousStorage;
  }
});

test('yes/no taps map to data updates without opening the app', () => {
  assert.deepEqual(
    notificationActionPatch('yes', { type: 'water', date: '2026-12-10' }),
    { kind: 'water', date: '2026-12-10' }
  );
  assert.equal(notificationActionPatch('no', { type: 'water' }), null);

  assert.deepEqual(
    notificationActionPatch('yes', { type: 'task', id: 't1', date: '2026-12-10' }),
    { kind: 'task', date: '2026-12-10', taskId: 't1', status: 'YES' }
  );
  assert.deepEqual(
    notificationActionPatch('no', { type: 'task', id: 't1', date: '2026-12-10' }),
    { kind: 'task', date: '2026-12-10', taskId: 't1', status: 'NO' }
  );

  // Reminders and other types have no status to record.
  assert.equal(notificationActionPatch('yes', { type: 'calendar' }), null);
  assert.equal(notificationActionPatch('tap', { type: 'task', id: 't1' }), null);
});

test('cleanup fires after the notification time (5 min for water, 15 otherwise)', () => {
  const at = new Date(2026, 11, 10, 9, 0, 0);
  assert.equal(
    cleanupAt({ schedule: { at } }),
    at.getTime() + CANCEL_AFTER_MINUTES * 60000
  );
  assert.equal(
    cleanupAt({ schedule: { at }, extra: { autoCancelMin: SHORT_CANCEL_MINUTES } }),
    at.getTime() + SHORT_CANCEL_MINUTES * 60000
  );
  assert.equal(cleanupAt({}), 0);
});
