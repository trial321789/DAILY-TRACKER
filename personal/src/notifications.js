/**
 * Local notifications.
 * ═══════════════════════════════════════════════════════════════════
 * Two layers, like the rest of the app:
 *
 *   - buildNotificationPlan(tables, now): pure. Reads the same tables
 *     the UI reads and returns the notifications that should exist
 *     (reminders, countdowns, work days, the nightly check-in).
 *   - syncNotifications(tables): native only. Cancels the notifications
 *     this app owns, then schedules the current plan through
 *     @capacitor/local-notifications.
 *
 * The plugin is imported dynamically, so the web preview and the tests
 * never load it.
 */

import { isTaskVisible } from './domain/schedule.js';
import { minutesOfTime, prettyTimeRange } from './ui/format.js';

export const NIGHTLY_ID = 1;

/** A shown notification is removed after this long without a response. */
export const CANCEL_AFTER_MINUTES = 15;

/** Water / break nudges vanish sooner - they are only useful right now. */
export const SHORT_CANCEL_MINUTES = 5;

/** Every notification fires this many minutes before its event. */
export const LEAD_MINUTES = 2;

const NIGHTLY_DAYS = 7;
const WATER_BASE = 100;
const BREAK_BASE = 200;
const HEALTH_DAYS = 3;
const HEALTH_HOURS = 24; // id span per day (any hour window fits)

/** Read a health window (start/end hour) from the app settings. */
function healthWindow(tables, key) {
  let windows = {};
  try {
    const row = (tables.settings || []).find((entry) => entry.key === 'health.windows');
    windows = row && row.value ? JSON.parse(row.value) : {};
  } catch (_) {
    windows = {};
  }

  const value = windows[key] || {};
  const start = Math.max(0, Math.min(23, Math.round(Number(value.start) || 9)));
  const end = Math.max(start + 1, Math.min(24, Math.round(Number(value.end) || 18)));
  return { start, end };
}
const CALENDAR_BASE = 1000;
const COUNTDOWN_BASE = 2000;
const WORK_MORNING_BASE = 3000;
const WORK_EVENING_BASE = 4000;
const HEALTH_POPUP_BASE = 5000;
const TASK_BASE = 6000;
const TASK_SPAN = 1000;
const TEST_ID = 9000;
const ID_LIMIT = 8000;

/** Action type with Yes/No buttons (Android shows them on the notification). */
export const ACTION_TYPE = 'lifeos-quick';

/** Times of day (device local time). Change here to retune the app. */
export const NOTIFICATION_TIMES = Object.freeze({
  nightly: { hour: 21, minute: 30 },
  countdown: { hour: 9, minute: 0 },
  workMorning: { hour: 8, minute: 30 },
  workEvening: { hour: 21, minute: 0 },
  calendarFallback: { hour: 9, minute: 0 }
});

const TYPE_ICONS = { reminder: '⏰', birthday: '🎂', anniversary: '💍' };

/* ── helpers ────────────────────────────────────────────────────── */

function dateAt(iso, hour, minute) {
  const match = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const date = new Date(
    Number(match[1]), Number(match[2]) - 1, Number(match[3]),
    hour, minute, 0, 0
  );
  return Number.isNaN(date.getTime()) ? null : date;
}

function timeOf(value) {
  const match = String(value || '').trim().match(/^(\d{1,2})[:.](\d{2})/);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  return { hour, minute };
}

function nextYearly(now, month, day, hour, minute) {
  if (!month || !day) return null;
  let date = new Date(now.getFullYear(), month - 1, day, hour, minute, 0, 0);
  if (date.getTime() <= now.getTime()) {
    date = new Date(now.getFullYear() + 1, month - 1, day, hour, minute, 0, 0);
  }
  return Number.isNaN(date.getTime()) ? null : date;
}

function midnight(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** A settings JSON value, or the fallback when it is absent or broken. */
function settingJson(tables, key, fallback) {
  try {
    const row = (tables.settings || []).find((entry) => entry.key === key);
    return row && row.value ? JSON.parse(row.value) : fallback;
  } catch (_) {
    return fallback;
  }
}

/**
 * Water, break and custom health nudges: one per slot of the Health
 * window, today and tomorrow. Pure data - the caller decides whether
 * they ring the full-screen alarm or a normal popup notification.
 */
export function buildHealthNudgePlan(tables, now = new Date()) {
  const nudges = [];
  const hhmm = (date) =>
    `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;

  const pushHealth = (window, interval, key, type, title, icon) => {
    const step = Math.max(5, Number(interval) || 60);

    for (let offset = 0; offset < 2; offset++) {
      const date = new Date(now);
      date.setDate(date.getDate() + offset);
      const iso =
        `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

      for (let minutes = window.start * 60; minutes < window.end * 60; minutes += step) {
        const at = new Date(
          date.getFullYear(), date.getMonth(), date.getDate(),
          Math.floor(minutes / 60), minutes % 60, 0, 0);
        const fireAt = new Date(at.getTime() - LEAD_MINUTES * 60000);
        if (fireAt.getTime() <= now.getTime()) continue;

        nudges.push({
          id: `${key}-${iso}-${Math.floor(minutes / 60)}-${minutes % 60}`,
          at: fireAt,
          eventAt: at,
          date: iso,
          title: `${icon} ${title}`,
          body: `${prettyTimeRange(hhmm(at))} · ${type === 'water' ? 'Drink water.' : type === 'break' ? 'Take a 5 minute break.' : title}`,
          type
        });
      }
    }
  };

  const windows = settingJson(tables, 'health.windows', {});
  pushHealth(healthWindow(tables, 'water'), (windows.water || {}).interval, 'water', 'water', 'Water', '💧');
  pushHealth(healthWindow(tables, 'break_count'), (windows.break_count || {}).interval, 'break', 'break', 'Break', '🧘');

  settingJson(tables, 'health.custom', []).forEach((item, index) => {
    const start = Math.max(0, Math.min(23, Math.round(Number(item.start) || 9)));
    const end = Math.max(start + 1, Math.min(24, Math.round(Number(item.end) || 18)));
    pushHealth(
      { start, end },
      item.interval,
      `custom-${item.id || index}`,
      'break',
      String(item.title || 'Health'),
      '💧'
    );
  });

  // Keep 5 minutes between nudges: the on-screen popup stays up for
  // SHORT_CANCEL_MINUTES, so two ringing at once would replace each other.
  const MIN_GAP_MS = SHORT_CANCEL_MINUTES * 60000;
  nudges.sort((a, b) => a.at - b.at);
  for (let index = 1; index < nudges.length; index++) {
    const previous = nudges[index - 1];
    if (nudges[index].at.getTime() - previous.at.getTime() >= MIN_GAP_MS) continue;

    const at = new Date(previous.at.getTime() + MIN_GAP_MS);
    nudges[index].at = at;
    nudges[index].eventAt = new Date(at.getTime() + LEAD_MINUTES * 60000);
    nudges[index].body = nudges[index].body.replace(/^\d\d:\d\d/, hhmm(nudges[index].eventAt));
  }

  return nudges;
}

/* ── the plan ──────────────────────────────────────────────────── */

/**
 * Everything that should be scheduled, sorted by time. Entries in the
 * past are dropped, so rescheduling is always safe.
 */
export function buildNotificationPlan(tables, now = new Date(), options = {}) {
  const plan = [];
  const add = (id, title, body, at, extra) => {
    if (!at) return;
    // Nudge a couple of minutes before the event itself.
    const fireAt = new Date(at.getTime() - LEAD_MINUTES * 60000);
    if (fireAt.getTime() <= now.getTime()) return;
    plan.push({
      id,
      title,
      body,
      actionTypeId: ACTION_TYPE,
      schedule: { at: fireAt, allowWhileIdle: true },
      extra
    });
  };

  // One-shot alarms only, never `every`: the plugin restarts repeating
  // alarms from "now + interval" whenever they are (re)scheduled, and we
  // reschedule on every launch and write, so they never actually fired.
  const dateKey = (date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

  const dayAt = (offset, hour, minute = 0) => {
    const date = new Date(now);
    date.setDate(date.getDate() + offset);
    date.setHours(hour, minute, 0, 0);
    return date;
  };

  // Nightly check-in for the coming week.
  for (let offset = 0; offset < NIGHTLY_DAYS; offset++) {
    add(
      NIGHTLY_ID + offset,
      'Night check-in',
      'Enter today’s activities before you sleep.',
      dayAt(offset, NOTIFICATION_TIMES.nightly.hour, NOTIFICATION_TIMES.nightly.minute),
      { type: 'nightly', date: dateKey(dayAt(offset, 0)) }
    );
  }

  // Health nudges are plain popups when the user picked the popup style;
  // in animation style they ring the full-screen alarm (see below).
  if (options.healthStyle === 'popup') {
    buildHealthNudgePlan(tables, now).forEach((nudge, index) => {
      add(HEALTH_POPUP_BASE + index, nudge.title, nudge.body, nudge.eventAt, {
        type: nudge.type,
        date: nudge.date,
        autoCancelMin: SHORT_CANCEL_MINUTES
      });
    });
  }

  // Today's and tomorrow's To Do tasks, at their planned time.
  for (let offset = 0; offset < 2; offset++) {
    const date = dayAt(offset, 0);
    const iso = dateKey(date);
    const civil = { y: date.getFullYear(), m0: date.getMonth(), d: date.getDate() };
    let index = 0;

    for (const task of tables.tasks || []) {
      if (task.archived) continue;
      if (!isTaskVisible(task, civil)) continue;
      const minutes = minutesOfTime(task.planned_time);
      if (minutes === null) continue;

      const entry = (tables.tracker_entries || []).find(
        (row) => row.date === iso && row.task_id === task.id
      );
      if (entry && entry.status) continue;

      const at = new Date(date);
      at.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
      add(
        TASK_BASE + offset * TASK_SPAN + index,
        task.area,
        `Planned ${prettyTimeRange(task.planned_time)}${task.head ? ` · ${task.head}` : ''}`,
        at,
        { type: 'task', id: task.id, date: iso }
      );
      index++;
    }
  }

  // Countdowns: a morning nudge on the deadline day.
  (tables.countdowns || []).forEach((item, index) => {
    if (item.status === 'done') return;
    const at = dateAt(item.deadline, NOTIFICATION_TIMES.countdown.hour, NOTIFICATION_TIMES.countdown.minute);
    if (!at) return;
    const days = Math.round((midnight(at) - midnight(now)) / 86400000);
    const body = days <= 0
      ? 'Deadline is today.'
      : `${days} day${days === 1 ? '' : 's'} left${item.notes ? ` · ${item.notes}` : ''}`;
    add(COUNTDOWN_BASE + index, item.title, body, at, { type: 'countdown', id: item.id });
  });

  // Work plan: morning plan, evening report entry.
  (tables.work_days || []).forEach((day, index) => {
    if (day.skipped) return;

    const morning = dateAt(
      day.date,
      NOTIFICATION_TIMES.workMorning.hour,
      NOTIFICATION_TIMES.workMorning.minute
    );
    if (day.planned_report) {
      const occurrence = day.planned_occurrence ? ` ×${day.planned_occurrence}` : '';
      add(WORK_MORNING_BASE + index, 'Today’s work plan',
        `${day.planned_report}${occurrence}`, morning, { type: 'work', id: day.id });
    }

    const evening = dateAt(
      day.date,
      NOTIFICATION_TIMES.workEvening.hour,
      NOTIFICATION_TIMES.workEvening.minute
    );
    if (!day.actual_report) {
      add(WORK_EVENING_BASE + index, 'Enter today’s work report',
        day.planned_report ? `Planned: ${day.planned_report}` : 'Log what you did today.',
        evening, { type: 'work', id: day.id });
    }
  });

  return plan.sort((a, b) => a.schedule.at - b.schedule.at).slice(0, 400);
}

/**
 * Alarms that ring the full-screen popup instead of a plain notification:
 * calendar reminders, plus the water and break nudges (gentle: one tone and
 * a static stick man). Calendar items fire at their time minus remind_min,
 * two minutes early like everything else.
 */
/** Ring offsets: the item's own lead plus the ones chosen in the UI. */
function reminderOffsets(tables, fallback) {
  let stored = null;
  try {
    const row = (tables.settings || []).find((entry) => entry.key === 'reminder.offsets');
    stored = row && row.value ? JSON.parse(row.value) : null;
  } catch (_) {
    stored = null;
  }

  return [fallback, ...(Array.isArray(stored) ? stored : [])]
    .map((value) => Math.max(0, Math.round(Number(value) || 0)))
    .filter((value, index, all) => all.indexOf(value) === index)
    .sort((a, b) => b - a)
    .slice(0, 4);
}

function offsetLabel(minutes) {
  const value = Number(minutes) || 0;
  if (value >= 60 && value % 60 === 0) return `${value / 60} h before`;
  return value ? `${value} min before` : '';
}

export function buildReminderAlarmPlan(tables, now = new Date(), options = {}) {
  const alarms = [];
  const fallback = NOTIFICATION_TIMES.calendarFallback;

  (tables.calendar_items || []).forEach((item, index) => {
    const title = item.title || 'Reminder';
    const body = [item.notes, item.time ? prettyTimeRange(item.time) : ''].filter(Boolean).join(' · ') || 'Daily Tracker reminder';
    const clock = timeOf(item.time) || fallback;
    const remind = Math.max(0, Number(item.remind_min) || 0);

    // The event time itself; every ring offset is subtracted below.
    let at = null;
    if (item.date) {
      at = dateAt(item.date, clock.hour, clock.minute);
    } else if (item.month && item.day) {
      at = nextYearly(now, Number(item.month), Number(item.day), clock.hour, clock.minute);
    }
    if (!at) return;

    // Ring at the item lead plus any extra offsets from the UI.
    for (const offset of reminderOffsets(tables, remind)) {
      const ringAt = new Date(at.getTime() - offset * 60000);
      const fireAt = new Date(ringAt.getTime() - LEAD_MINUTES * 60000);
      if (fireAt.getTime() <= now.getTime()) continue;

      alarms.push({
        id: `${item.id || `cal-${index}`}-${offset}`,
        at: fireAt,
        title,
        body: offset ? `${body} · ${offsetLabel(offset)}` : body,
        type: 'reminder'
      });
    }
  });

  // Water, break and any custom health section: one popup per slot of
  // the Health window, today and tomorrow. They use a single
  // notification tone, not a looping alarm. Android limits how many
  // alarms an app can keep, so the step is at least an hour.
  //
  // With the popup style they are posted as normal notifications
  // instead (see buildNotificationPlan), so nothing is scheduled here.
  if (options.healthStyle !== 'popup') {
    for (const nudge of buildHealthNudgePlan(tables, now)) {
      alarms.push({
        id: nudge.id,
        at: nudge.at,
        title: nudge.title,
        body: nudge.body,
        type: nudge.type
      });
    }
  }

  return alarms.sort((a, b) => a.at - b.at).slice(0, 400);
}

/**
 * What tapping Yes/No on a notification should change in the app data.
 * Pure: the UI applies the patch through the repository. Returns null
 * when there is nothing to update (the notification is only dismissed).
 */
export function notificationActionPatch(actionId, extra = {}) {
  if (actionId !== 'yes' && actionId !== 'no') return null;

  if (extra.type === 'water') {
    if (actionId !== 'yes') return null;
    return { kind: 'water', date: extra.date || '' };
  }

  if (extra.type === 'task' && extra.id) {
    return {
      kind: 'task',
      date: extra.date || '',
      taskId: extra.id,
      status: actionId === 'yes' ? 'YES' : 'NO'
    };
  }

  return null;
}

/** When a shown notification should be removed (its time + auto-cancel). */
export function cleanupAt(entry) {
  const at = entry && entry.schedule && entry.schedule.at;
  if (!at) return 0;
  const minutes =
    Number(entry.extra && entry.extra.autoCancelMin) || CANCEL_AFTER_MINUTES;
  return at.getTime() + minutes * 60000;
}

/* ── native side ──────────────────────────────────────────────── */

function isNative() {
  return Boolean(
    globalThis.Capacitor &&
    typeof globalThis.Capacitor.isNativePlatform === 'function' &&
    globalThis.Capacitor.isNativePlatform()
  );
}

function owned(id) {
  return (
    id === TEST_ID ||
    (id >= NIGHTLY_ID && id < NIGHTLY_ID + NIGHTLY_DAYS) ||
    (id >= WATER_BASE && id < WATER_BASE + HEALTH_DAYS * HEALTH_HOURS) ||
    (id >= BREAK_BASE && id < BREAK_BASE + HEALTH_DAYS * HEALTH_HOURS) ||
    (id >= HEALTH_POPUP_BASE && id < TASK_BASE) ||
    (id >= CALENDAR_BASE && id < ID_LIMIT)
  );
}

async function ensureActionTypes(LocalNotifications) {
  await LocalNotifications.registerActionTypes({
    types: [
      {
        id: ACTION_TYPE,
        actions: [
          { id: 'yes', title: 'Yes' },
          { id: 'no', title: 'No', destructive: true }
        ]
      }
    ]
  });
}

/**
 * Heads-up channel: HIGH importance is what makes Android show the
 * popup above other apps (the plugin's default channel is lower).
 */
export const HIGH_CHANNEL = 'lifeos_high';

async function ensureChannel(LocalNotifications) {
  try {
    await LocalNotifications.createChannel({
      id: HIGH_CHANNEL,
      name: 'Daily Tracker reminders',
      description: 'Pop-up reminders above other apps',
      importance: 5, // IMPORTANCE_HIGH
      visibility: 1,
      vibration: true
    });
  } catch (_) {
    // Older plugin, or the channel already exists.
  }
}

const NOTIFICATION_LOG_KEY = 'lifeos.notif.times';

function readLog() {
  try {
    const raw = globalThis.localStorage && globalThis.localStorage.getItem(NOTIFICATION_LOG_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch (_) {
    return {};
  }
}

function writeLog(log) {
  try {
    if (globalThis.localStorage) {
      globalThis.localStorage.setItem(NOTIFICATION_LOG_KEY, JSON.stringify(log));
    }
  } catch (_) {
    // Storage can be unavailable; the native cleanup alarms still run.
  }
}

/** Remember when each notification fires so stale ones can be pruned later. */
function rememberPlan(plan) {
  const log = readLog();
  const cutoff = Date.now() - 7 * 86400000;
  for (const key of Object.keys(log)) {
    if (Number(log[key]) < cutoff) delete log[key];
  }
  for (const entry of plan) log[entry.id] = entry.schedule.at.getTime();
  writeLog(log);
  return log;
}

/** Remove delivered notifications that were not answered within 15 min. */
async function pruneDelivered(LocalNotifications, plan, log, now) {
  let delivered = [];
  try {
    const result = await LocalNotifications.getDeliveredNotifications();
    delivered = result.notifications || [];
  } catch (_) {
    return;
  }

  const planned = new Set(plan.map((entry) => String(entry.id)));
  const expired = delivered
    .filter((notification) => owned(notification.id) && !planned.has(String(notification.id)))
    .filter((notification) => {
      const at = Number(log[notification.id]);
      return Number.isFinite(at) && now.getTime() > at + CANCEL_AFTER_MINUTES * 60000;
    })
    .map((notification) => notification.id);

  if (expired.length) {
    try {
      await LocalNotifications.removeDeliveredNotificationsById({ ids: expired });
    } catch (_) {
      // Best effort: the native cleanup alarms handle the normal case.
    }
  }
}

/** Arm a native alarm that cancels each notification 15 min after it fires. */
async function armCleanup(LocalNotifications, plan, log) {
  const items = plan.map((entry) => ({ id: entry.id, at: cleanupAt(entry) }));

  // Notifications already showing (e.g. after a reboot) get theirs too.
  try {
    const delivered = await LocalNotifications.getDeliveredNotifications();
    const nowMs = Date.now();
    for (const notification of delivered.notifications || []) {
      if (!owned(notification.id)) continue;
      const at = Number(log[notification.id]);
      if (!Number.isFinite(at)) continue;
      const due = at + CANCEL_AFTER_MINUTES * 60000;
      if (due > nowMs) items.push({ id: notification.id, at: due });
    }
  } catch (_) {
    // The delivered list is only available on native; the plan still works.
  }

  try {
    const { registerPlugin } = await import('@capacitor/core');
    const NotificationCleanup = registerPlugin('NotificationCleanup');
    await NotificationCleanup.schedule({ items });
  } catch (_) {
    // Older builds may not ship the cleanup plugin; scheduling still works.
  }
}

/** Keep one native full-screen alarm per future reminder. */
const ALARM_LOG_KEY = 'lifeos.alarm.ids';

function readAlarmLog() {
  try {
    const raw = globalThis.localStorage && globalThis.localStorage.getItem(ALARM_LOG_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    // Older format was a plain id array.
    if (Array.isArray(parsed)) return Object.fromEntries(parsed.map((id) => [id, 0]));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (_) {
    return {};
  }
}

function writeAlarmLog(entries) {
  try {
    if (globalThis.localStorage) {
      globalThis.localStorage.setItem(ALARM_LOG_KEY, JSON.stringify(entries));
    }
  } catch (_) {
    // Storage unavailable; alarms are still scheduled.
  }
}

export async function syncReminderAlarms(alarms, alarmPlugin = null) {
  try {
    let Alarm = alarmPlugin;
    if (!Alarm) {
      const { registerPlugin } = await import('@capacitor/core');
      Alarm = registerPlugin('Alarm');
    }

    const nowMs = Date.now();
    const previous = readAlarmLog();
    const current = new Map(alarms.map((entry) => [entry.id, entry.at.getTime()]));

    // Only alarms that are really armed end up in the log: a failed call
    // must be retried on the next sync instead of looking armed forever.
    const armed = new Map();

    for (const [id, at] of Object.entries(previous)) {
      // Gone from the plan while still in the future: the reminder was
      // deleted or moved. Past ones may be a snoozed alarm - leave them.
      if (current.has(id) || Number(at) <= nowMs) continue;
      try {
        await Alarm.cancel({ id });
      } catch (_) {
        armed.set(id, Number(at));
      }
    }

    for (const entry of alarms) {
      const previousAt = previous[entry.id];
      // Already armed for the same time: scheduling again would stack a
      // second copy of the alarm on every boot and every edit.
      if (previousAt !== undefined && Number(previousAt) === entry.at.getTime()) {
        armed.set(entry.id, entry.at.getTime());
        continue;
      }

      try {
        if (previousAt !== undefined) await Alarm.cancel({ id: entry.id });
        await Alarm.schedule({
          id: entry.id,
          at: entry.at.getTime(),
          title: entry.title,
          body: entry.body,
          type: entry.type || ''
        });
        armed.set(entry.id, entry.at.getTime());
      } catch (_) {
        // Left out of the log so the next sync tries again.
      }
    }

    writeAlarmLog(Object.fromEntries(armed));
  } catch (_) {
    // Older build without the Alarm plugin.
  }
}

/**
 * Make the device match the plan. Safe to call on every boot and after
 * every write: it always replaces the previous set.
 */
export async function syncNotifications(tables, now = new Date(), options = {}) {
  if (!isNative()) return { skipped: 'not-native' };

  const { LocalNotifications } = await import('@capacitor/local-notifications');

  let permission = await LocalNotifications.checkPermissions();
  if (permission.display !== 'granted') {
    permission = await LocalNotifications.requestPermissions();
  }
  if (permission.display !== 'granted') return { skipped: 'permission' };

  const pending = await LocalNotifications.getPending();
  const ours = (pending.notifications || [])
    .filter((notification) => owned(notification.id))
    .map((notification) => ({ id: notification.id }));
  if (ours.length) await LocalNotifications.cancel({ notifications: ours });

  const plan = buildNotificationPlan(tables || {}, now, options);
  const alarmPlan = buildReminderAlarmPlan(tables || {}, now, options);
  const log = rememberPlan(plan);
  await pruneDelivered(LocalNotifications, plan, log, now);
  await armCleanup(LocalNotifications, plan, log);
  await syncReminderAlarms(alarmPlan);

  // Split for the UI: alarms = reminders, on-screen = health, pop-up = To Do.
  const counts = { alarm: 0, onscreen: 0, popup: plan.length };
  for (const entry of alarmPlan) {
    if (entry.type === 'reminder') counts.alarm++;
    else counts.onscreen++;
  }

  const nextAt = [...plan.map((entry) => entry.schedule.at), ...alarmPlan.map((entry) => entry.at)]
    .filter((at) => at && at.getTime() > now.getTime())
    .sort((a, b) => a - b)[0];

  if (!plan.length) return { scheduled: 0, alarms: alarmPlan.length, counts, nextAt: nextAt ? nextAt.toISOString() : '' };

  await ensureActionTypes(LocalNotifications);
  await ensureChannel(LocalNotifications);
  await LocalNotifications.schedule({
    notifications: plan.map((entry) => ({ ...entry, channelId: HIGH_CHANNEL }))
  });

  let exact = true;
  try {
    const setting = await LocalNotifications.checkExactNotificationSetting();
    exact = setting.exact_alarm === 'granted';
  } catch (_) {
    // Older Android has no exact-alarm setting.
  }

  return { scheduled: plan.length, alarms: alarmPlan.length, counts, exact, nextAt: nextAt ? nextAt.toISOString() : '' };
}

/** Fire a notification in 5 seconds so the user can verify the setup. */
export async function sendTestNotification() {
  if (!isNative()) return { skipped: 'not-native' };

  const { LocalNotifications } = await import('@capacitor/local-notifications');
  let permission = await LocalNotifications.checkPermissions();
  if (permission.display !== 'granted') {
    permission = await LocalNotifications.requestPermissions();
  }
  if (permission.display !== 'granted') return { skipped: 'permission' };

  await ensureActionTypes(LocalNotifications);
  await ensureChannel(LocalNotifications);
  await LocalNotifications.schedule({
    notifications: [
      {
        id: TEST_ID,
        title: 'Daily Tracker test',
        body: 'If you see this, notifications work. Yes/No buttons included.',
        actionTypeId: ACTION_TYPE,
        channelId: HIGH_CHANNEL,
        schedule: { at: new Date(Date.now() + 5000), allowWhileIdle: true },
        extra: { type: 'test' }
      }
    ]
  });

  return { scheduled: 1 };
}

/**
 * Test alarm: rings in 10 seconds on the full-screen alarm activity
 * (looping alarm sound + vibration until Dismiss). Reminders, aims and
 * special events will ring through the same path later.
 */
export async function sendTestAlarm() {
  if (!isNative()) return { skipped: 'not-native' };

  // The full-screen intent is a notification on Android 13+, so ask
  // for the display permission through the notifications plugin.
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  let permission = await LocalNotifications.checkPermissions();
  if (permission.display !== 'granted') {
    permission = await LocalNotifications.requestPermissions();
  }
  if (permission.display !== 'granted') return { skipped: 'permission' };

  try {
    const { registerPlugin } = await import('@capacitor/core');
    const Alarm = registerPlugin('Alarm');
    await Alarm.schedule({
      id: 'test-water-animation',
      at: Date.now() + 10000,
      title: 'Water',
      body: 'Drink water.',
      type: 'water'
    });
    return { scheduled: 1 };
  } catch (error) {
    throw new Error(String((error && error.message) || error));
  }
}
