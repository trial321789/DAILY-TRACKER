import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildNotificationPlan,
  syncNotifications,
  notificationActionPatch,
  cleanupAt,
  NIGHTLY_ID,
  NOTIFICATION_TIMES,
  CANCEL_AFTER_MINUTES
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

test('plan is sorted, capped and has unique ids', () => {
  assert.ok(plan.length > 0 && plan.length <= 200);
  for (let i = 1; i < plan.length; i++) {
    assert.ok(plan[i - 1].schedule.at <= plan[i].schedule.at);
  }
  assert.equal(new Set(plan.map((p) => p.id)).size, plan.length);
});

test('nightly check-in is a one-shot alarm for each coming day', () => {
  const nightly = plan.filter((p) => p.extra.type === 'nightly');
  assert.equal(nightly.length, 7);
  assert.equal(nightly[0].schedule.at.getHours(), NOTIFICATION_TIMES.nightly.hour);
  assert.equal(nightly[0].schedule.at.getMinutes(), NOTIFICATION_TIMES.nightly.minute);
  assert.equal(nightly[0].schedule.every, undefined, 'never repeating');

  // Rescheduling a minute later must not push the alarm a day forward.
  const later = buildNotificationPlan(tables, new Date(NOW.getTime() + 60000));
  const laterNightly = later.find((p) => p.extra.type === 'nightly');
  assert.equal(laterNightly.schedule.at.getTime(), nightly[0].schedule.at.getTime());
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
  assert.equal(future.schedule.at.getHours(), 14);
  assert.equal(future.schedule.at.getMinutes(), 0);

  // Done today, so no alarm today (tomorrow still gets one).
  assert.equal(
    result.find((p) => p.extra.type === 'task' && p.extra.id === 't2' && p.extra.date === iso),
    undefined
  );
  assert.ok(result.find((p) => p.extra.type === 'task' && p.extra.id === 't2'));
});

test('calendar reminders fire at time minus remind_min and skip the past', () => {
  const meeting = find((p) => p.extra.id === 'cal_1');
  assert.ok(meeting);
  assert.match(meeting.title, /Meeting/);
  assert.equal(meeting.schedule.at.getFullYear(), 2026);
  assert.equal(meeting.schedule.at.getMonth(), 11);
  assert.equal(meeting.schedule.at.getDate(), 20);
  assert.equal(meeting.schedule.at.getHours(), 18);
  assert.equal(meeting.schedule.at.getMinutes(), 15);

  assert.equal(find((p) => p.extra.id === 'cal_2'), undefined);
});

test('yearly items resolve to the next occurrence', () => {
  const years = find((p) => p.extra.id === 'cal_3');
  assert.ok(years);
  assert.equal(years.schedule.at.getFullYear(), 2026);
  assert.equal(years.schedule.at.getMonth(), 11);
  assert.equal(years.schedule.at.getDate(), 31);
  assert.equal(years.schedule.at.getHours(), 10);
});

test('countdowns nudge on the deadline and completed ones stay quiet', () => {
  const exam = find((p) => p.extra.id === 'c1');
  assert.ok(exam);
  assert.equal(exam.schedule.at.getDate(), 15);
  assert.equal(exam.schedule.at.getHours(), NOTIFICATION_TIMES.countdown.hour);
  assert.match(exam.body, /5 days left/);

  assert.equal(find((p) => p.extra.id === 'c2'), undefined);
});

test('work days get a morning plan and an evening report reminder', () => {
  const morning = find((p) => p.extra.id === 'w1' && p.title.includes('work plan'));
  assert.ok(morning);
  assert.equal(morning.schedule.at.getDate(), 12);
  assert.equal(morning.schedule.at.getHours(), NOTIFICATION_TIMES.workMorning.hour);
  assert.match(morning.body, /SAMPLE ×2/);

  const evening = find((p) => p.extra.id === 'w1' && p.title.includes('work report'));
  assert.ok(evening);
  assert.equal(evening.schedule.at.getHours(), NOTIFICATION_TIMES.workEvening.hour);

  // w2 already has the actual report, so no evening nudge; w3 is in the past.
  assert.ok(find((p) => p.extra.id === 'w2' && p.title.includes('work plan')));
  assert.equal(find((p) => p.extra.id === 'w2' && p.title.includes('work report')), undefined);
  assert.equal(find((p) => p.extra.id === 'w3'), undefined);
});

test('sync is a no-op outside the native app', async () => {
  assert.deepEqual(await syncNotifications(tables, NOW), { skipped: 'not-native' });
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

test('cleanup fires 15 minutes after the notification time', () => {
  const at = new Date(2026, 11, 10, 9, 0, 0);
  assert.equal(
    cleanupAt({ schedule: { at } }),
    at.getTime() + CANCEL_AFTER_MINUTES * 60000
  );
  assert.equal(cleanupAt({}), 0);
});
