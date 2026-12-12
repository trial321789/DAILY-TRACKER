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

export const NIGHTLY_ID = 1;
const CALENDAR_BASE = 1000;
const COUNTDOWN_BASE = 2000;
const WORK_MORNING_BASE = 3000;
const WORK_EVENING_BASE = 4000;
const ID_LIMIT = WORK_EVENING_BASE + 1000;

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

function nextAt(now, hour, minute) {
  const date = new Date(now);
  date.setHours(hour, minute, 0, 0);
  if (date.getTime() <= now.getTime()) date.setDate(date.getDate() + 1);
  return date;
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

/* ── the plan ──────────────────────────────────────────────────── */

/**
 * Everything that should be scheduled, sorted by time. Entries in the
 * past are dropped, so rescheduling is always safe.
 */
export function buildNotificationPlan(tables, now = new Date()) {
  const plan = [];
  const add = (id, title, body, at, extra) => {
    if (!at || at.getTime() <= now.getTime()) return;
    plan.push({
      id,
      title,
      body,
      schedule: { at, allowWhileIdle: true },
      extra
    });
  };

  // Nightly check-in: one repeating alarm.
  const nightly = nextAt(now, NOTIFICATION_TIMES.nightly.hour, NOTIFICATION_TIMES.nightly.minute);
  plan.push({
    id: NIGHTLY_ID,
    title: '🌙 Night check-in',
    body: 'Enter today’s activities before you sleep.',
    schedule: {
      at: nightly,
      repeats: true,
      every: 'day',
      allowWhileIdle: true
    },
    extra: { type: 'nightly' }
  });

  // Reminders / birthdays / anniversaries from CALENDAR_ITEMS.
  (tables.calendar_items || []).forEach((item, index) => {
    const title = `${TYPE_ICONS[item.type] || '⏰'} ${item.title || 'Reminder'}`;
    const body = [item.notes, item.time].filter(Boolean).join(' · ') || 'Daily Tracker reminder';
    const fallback = NOTIFICATION_TIMES.calendarFallback;
    const clock = timeOf(item.time) || fallback;
    const remind = Math.max(0, Number(item.remind_min) || 0);

    let at = null;
    if (item.date) {
      at = dateAt(item.date, clock.hour, clock.minute);
      if (at) at = new Date(at.getTime() - remind * 60000);
    } else if (item.month && item.day) {
      at = nextYearly(now, Number(item.month), Number(item.day), clock.hour, clock.minute);
      if (at) at = new Date(at.getTime() - remind * 60000);
    }

    add(CALENDAR_BASE + index, title, body, at, { type: 'calendar', id: item.id });
  });

  // Countdowns: a morning nudge on the deadline day.
  (tables.countdowns || []).forEach((item, index) => {
    if (item.status === 'done') return;
    const at = dateAt(item.deadline, NOTIFICATION_TIMES.countdown.hour, NOTIFICATION_TIMES.countdown.minute);
    if (!at) return;
    const days = Math.round((midnight(at) - midnight(now)) / 86400000);
    const body = days <= 0
      ? 'Deadline is today.'
      : `${days} day${days === 1 ? '' : 's'} left${item.notes ? ` · ${item.notes}` : ''}`;
    add(COUNTDOWN_BASE + index, `⏳ ${item.title}`, body, at, { type: 'countdown', id: item.id });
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
      add(WORK_MORNING_BASE + index, '📋 Today’s work plan',
        `${day.planned_report}${occurrence}`, morning, { type: 'work', id: day.id });
    }

    const evening = dateAt(
      day.date,
      NOTIFICATION_TIMES.workEvening.hour,
      NOTIFICATION_TIMES.workEvening.minute
    );
    if (!day.actual_report) {
      add(WORK_EVENING_BASE + index, '📝 Enter today’s work report',
        day.planned_report ? `Planned: ${day.planned_report}` : 'Log what you did today.',
        evening, { type: 'work', id: day.id });
    }
  });

  return plan.sort((a, b) => a.schedule.at - b.schedule.at).slice(0, 200);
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
  return id === NIGHTLY_ID || (id >= CALENDAR_BASE && id < ID_LIMIT);
}

/**
 * Make the device match the plan. Safe to call on every boot and after
 * every write: it always replaces the previous set.
 */
export async function syncNotifications(tables, now = new Date()) {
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

  const plan = buildNotificationPlan(tables || {}, now);
  if (!plan.length) return { scheduled: 0 };

  await LocalNotifications.schedule({ notifications: plan });
  return { scheduled: plan.length };
}
