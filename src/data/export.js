/**
 * SQLite -> legacy export bundle.
 * ═══════════════════════════════════════════════════════════════════
 * The exact inverse of `importers.js`. It produces the same
 * `{meta, sheets:{name:{headers, rows}}}` shape as
 * `tools/appsscript/export.gs`, so:
 *
 *   - a user can keep a readable JSON backup without Google Sheets;
 *   - the migration can be tested as a round trip
 *     (import -> SQLite -> export -> import must be identical);
 *   - the author can push data back to the old app during the
 *     transition (Phase 1 item 5).
 *
 * Dates are written in the legacy display form (`dd-MMM-yyyy`) and times
 * as `HH.mm`, because those are the formats the legacy app and the
 * importer both understand.
 */

import { isoToDMY, parseClock, formatDotTime } from '../core/datetime.js';
import { serializeNoteItems } from '../domain/notes.js';

const NOTE_CATEGORIES = ['positive', 'improve', 'common', 'learned', 'office'];

function dmy(iso) {
  return iso ? isoToDMY(iso) : '';
}

function dotTime(hhmm) {
  const t = parseClock(hhmm);
  return t ? formatDotTime(t) : '';
}

/** Legacy code forced text dates with a leading apostrophe. */
function quotedDate(iso) {
  const value = dmy(iso);
  return value ? `'${value}` : '';
}

function query(db, sql, ...params) {
  return db.prepare(sql).all(...params);
}

/* ────────────────────────────────────────────────────────────────
   Individual sheets
   ──────────────────────────────────────────────────────────────── */

function masterData(db) {
  const rows = query(
    db,
    `SELECT head, sub_category, area, planned_time, alternate_days,
            burn_calories, reference
       FROM tasks
      WHERE archived = 0
      ORDER BY sort_order, area`
  ).map((t) => [
    t.head, t.sub_category, t.area, t.planned_time, t.alternate_days,
    t.burn_calories, t.reference
  ]);

  return {
    headers: [
      'Head', 'Sub Category', 'Area', 'Planned Time', 'Alternate Days',
      'Calories Burn', 'Reference'
    ],
    rows
  };
}

function masterTracker(db) {
  const tasks = query(
    db,
    `SELECT * FROM tasks ORDER BY archived, sort_order, area`
  );
  const active = tasks.filter((t) => !t.archived);
  const archived = tasks.filter((t) => t.archived);

  const dates = query(
    db,
    `SELECT date FROM tracker_entries
     UNION SELECT date FROM day_abandons
     ORDER BY date DESC`
  ).map((r) => r.date);

  const entries = new Map();
  for (const e of query(db, 'SELECT * FROM tracker_entries')) {
    entries.set(`${e.task_id}|${e.date}`, e);
  }

  const abandons = new Map(
    query(db, 'SELECT date, reason FROM day_abandons').map((r) => [r.date, r.reason])
  );

  const headers = [
    'Head', 'Sub Category', 'Area', 'Type', 'Alternate Days',
    ...dates.map(dmy)
  ];

  const rows = [];
  const taskRows = (task, headLabel) => {
    const byType = {
      STATUS: (iso) => (entries.get(`${task.id}|${iso}`) || {}).status || '',
      PLAN: (iso) => (entries.get(`${task.id}|${iso}`) || {}).planned_time || '',
      ACTUAL: (iso) => (entries.get(`${task.id}|${iso}`) || {}).actual_time || '',
      REASON: (iso) => (entries.get(`${task.id}|${iso}`) || {}).reason || ''
    };

    // Only emit the 4-row block when at least one cell has content.
    const hasContent = dates.some((iso) =>
      Object.values(byType).some((get) => String(get(iso)).trim() !== '')
    );
    if (!hasContent) return;

    for (const type of ['STATUS', 'PLAN', 'ACTUAL', 'REASON']) {
      rows.push([
        headLabel, task.sub_category, task.area, type, task.alternate_days,
        ...dates.map((iso) => byType[type](iso))
      ]);
    }
  };

  active.forEach((task) => taskRows(task, task.head));

  rows.push(new Array(headers.length).fill(''));
  rows.push(['📊 SUMMARY', ...new Array(headers.length - 1).fill('')]);
  rows.push(new Array(headers.length).fill(''));
  rows.push([
    '📊 ABANDONED REASON', '—', '', 'REASON', '',
    ...dates.map((iso) => abandons.get(iso) || '')
  ]);
  rows.push(new Array(headers.length).fill(''));

  if (archived.length) {
    rows.push(['🗄️  INACTIVE / ARCHIVED TASKS', ...new Array(headers.length - 1).fill('')]);
    rows.push(new Array(headers.length).fill(''));
    archived.forEach((task) => taskRows(task, `🗄️ ${task.head}`));
  }

  return { headers, rows };
}

function workPlan(db) {
  return {
    headers: [
      'Date', 'DAY', 'Planned Report', 'Planned Occurrence',
      'Actual Report', 'Actual Occurrence', 'ADDITIONAL REPORT', 'NOTES', 'Skip'
    ],
    rows: query(db, 'SELECT * FROM work_days ORDER BY date').map((w) => [
      dmy(w.date), w.day_name, w.planned_report, w.planned_occurrence,
      w.actual_report, w.actual_occurrence, w.additional_report,
      w.notes, w.skipped ? 'YES' : ''
    ])
  };
}

function foodCatalogue(db) {
  return {
    headers: [
      'mealType', 'name', 'category', 'subCategory', '', 'calories',
      'protein', 'defaultQty', 'isDefault'
    ],
    rows: query(db, 'SELECT * FROM foods ORDER BY name').map((f) => [
      f.meal_types, f.name, f.category, f.sub_category, '', f.calories,
      f.protein, f.default_qty, f.is_default ? 'YES' : ''
    ])
  };
}

function foodLog(db) {
  return {
    headers: [
      'Date', 'Meal', 'Slot', 'Main Food', 'Main Qty', 'Kolambu',
      'Kolambu Qty', 'Side 1', 'Side 1 Qty', 'Side 2', 'Side 2 Qty',
      'Time', 'Calories', 'Protein'
    ],
    rows: query(db, 'SELECT * FROM food_entries ORDER BY date, sort_order').map((f) => [
      dmy(f.date), f.meal, f.slot, f.main_food, f.main_qty, f.kolambu,
      f.kolambu_qty, f.side1, f.side1_qty, f.side2, f.side2_qty,
      dotTime(f.time), f.calories, f.protein
    ])
  };
}

function nutritionSummary(db) {
  return {
    headers: [
      'Date', 'Target', 'Food Consumed', 'Food Deficit', 'Workout Burn',
      'Total Deficit', 'Status', 'Watch Burn'
    ],
    rows: query(db, 'SELECT * FROM nutrition_days ORDER BY date').map((n) => [
      dmy(n.date), n.target, n.food_consumed, n.food_deficit, n.workout_burn,
      n.total_deficit, n.status, n.watch_burn
    ])
  };
}

function healthHabits(db) {
  return {
    headers: [
      'Date', 'WaterCount', 'BreakCount', 'HairCount', 'FaceCount',
      'TeethCount', 'WaterTarget', 'BreakTarget', 'HairTarget',
      'FaceTarget', 'TeethTarget', 'SavedAt', 'CyclingM', 'CyclingE',
      'Skipping', 'Steps'
    ],
    rows: query(db, 'SELECT * FROM health_days ORDER BY date').map((h) => [
      dmy(h.date), h.water, h.break_count, h.hair, h.face, h.teeth,
      h.water_target, h.break_target, h.hair_target, h.face_target,
      h.teeth_target, h.saved_at, h.cycling_m, h.cycling_e, h.skipping,
      h.steps
    ])
  };
}

function healthLog(db) {
  return {
    headers: ['Timestamp', 'Date', 'Type', 'Value', 'Source'],
    rows: query(db, 'SELECT * FROM health_events ORDER BY at, id').map((h) => [
      h.at, dmy(h.date), h.type, h.value, h.source
    ])
  };
}

function everydayNotes(db) {
  const dates = query(db, 'SELECT DISTINCT date FROM note_items ORDER BY date');
  const items = query(db, 'SELECT * FROM note_items ORDER BY date, category, position');

  const rows = dates.map(({ date }) => {
    const forDate = items.filter((i) => i.date === date);
    const cells = NOTE_CATEGORIES.map((category) =>
      serializeNoteItems(forDate.filter((i) => i.category === category))
    );
    const savedAt = forDate.reduce(
      (latest, i) => (i.updated_at > latest ? i.updated_at : latest),
      ''
    );
    return [dmy(date), ...cells, savedAt];
  });

  return {
    headers: [
      'Date', 'Positive', 'Improve', 'Common', 'Learned', 'Office', 'SavedAt'
    ],
    rows
  };
}

function calendarItems(db) {
  return {
    headers: [
      'ID', 'Type', 'Date', 'Time', 'Month', 'Day', 'Title', 'Notes',
      'RemindMin', 'Status', 'LastYear', 'EventId', 'UpdatedAt'
    ],
    rows: query(db, 'SELECT * FROM calendar_items ORDER BY id').map((c) => [
      c.id, c.type, quotedDate(c.date), dotTime(c.time),
      c.month === null ? '' : c.month,
      c.day === null ? '' : c.day,
      c.title, c.notes, c.remind_min, c.status, c.last_year, c.event_id,
      c.updated_at
    ])
  };
}

function countdowns(db) {
  return {
    headers: [
      'ID', 'Emoji', 'Title', 'Deadline', 'Notes', 'Status',
      'CreatedAt', 'UpdatedAt'
    ],
    rows: query(db, 'SELECT * FROM countdowns ORDER BY id').map((c) => [
      c.id, c.emoji, c.title, dmy(c.deadline), c.notes, c.status,
      c.created_at, c.updated_at
    ])
  };
}

function aims(db) {
  return {
    headers: ['ID', 'Emoji', 'Title', 'Notes', 'StartDate', 'CreatedAt'],
    rows: query(db, 'SELECT * FROM aims ORDER BY id').map((a) => [
      a.id, a.emoji, a.title, a.notes, dmy(a.start_date), a.created_at
    ])
  };
}

function aimEntries(db) {
  return {
    headers: ['ID', 'AimID', 'Date', 'Type', 'Text', 'CreatedAt'],
    rows: query(db, 'SELECT * FROM aim_entries ORDER BY id').map((a) => [
      a.id, a.aim_id, dmy(a.date), a.type, a.text, a.created_at
    ])
  };
}

function streakLog(db) {
  return {
    headers: ['Date', 'Manual', 'At'],
    rows: query(db, 'SELECT * FROM streak_overrides ORDER BY date').map((s) => [
      dmy(s.date), s.manual, s.at
    ])
  };
}

function timeSkips(db) {
  return {
    headers: ['ID', 'Date', 'FromTime', 'ToTime', 'Title', 'Notes', 'CreatedAt'],
    rows: query(db, 'SELECT * FROM time_skips ORDER BY date, id').map((t) => [
      t.id, quotedDate(t.date), dotTime(t.from_time), dotTime(t.to_time),
      t.title, t.notes, t.created_at
    ])
  };
}

/* ────────────────────────────────────────────────────────────────
   Bundle
   ──────────────────────────────────────────────────────────────── */

function settingMap(db) {
  const out = {};
  for (const s of query(db, 'SELECT key, value FROM settings')) out[s.key] = s.value;
  return out;
}

/**
 * Build the legacy bundle.
 *
 * @param {object} db  any connection with prepare().all()/get()
 * @param {object} [overrides]  meta fields to force (e.g. exportedAt)
 */
export function exportBundle(db, overrides = {}) {
  const settings = settingMap(db);
  const sheets = {
    'MASTER DATA': masterData(db),
    'MASTER TRACKER': masterTracker(db),
    'WORK PLAN VS ACTUAL': workPlan(db),
    FOOD_CALORIES_DB: foodCatalogue(db),
    FOOD_LOG: foodLog(db),
    NUTRITION_SUMMARY: nutritionSummary(db),
    HEALTH_HABITS: healthHabits(db),
    HEALTH_LOG: healthLog(db),
    EVERYDAY_NOTES: everydayNotes(db),
    CALENDAR_ITEMS: calendarItems(db),
    COUNTDOWNS: countdowns(db),
    AIMS: aims(db),
    AIM_ENTRIES: aimEntries(db),
    STREAK_LOG: streakLog(db),
    TIME_SKIPS: timeSkips(db)
  };

  const counts = {};
  for (const [name, sheet] of Object.entries(sheets)) counts[name] = sheet.rows.length;

  const meta = {
    app: 'lifeos',
    formatVersion: 1,
    exportedAt: overrides.exportedAt || settings['migration.exported_at'] || '',
    timeZone: overrides.timeZone || settings.timezone || 'Asia/Kolkata',
    spreadsheetId: overrides.spreadsheetId || '',
    spreadsheetName: overrides.spreadsheetName || 'LifeOS local export',
    counts
  };

  return { meta, sheets };
}

/** Re-import helper: the bundle as pretty JSON. */
export function exportJSON(db, overrides = {}) {
  return JSON.stringify(exportBundle(db, overrides), null, 2);
}
