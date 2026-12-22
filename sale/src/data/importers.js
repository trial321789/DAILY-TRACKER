/**
 * Legacy Sheets -> v1 entity importers.
 * ═══════════════════════════════════════════════════════════════════
 * Every importer is pure: it takes the parsed export bundle and returns
 * plain row objects plus rejects/warnings. Nothing here touches SQLite,
 * so the mapping can be unit-tested against fixtures without a database.
 *
 * Design rules
 * ------------
 *   1. Never guess a date. `isoDate()` returns '' and we record a reject.
 *   2. Never drop a row silently. Either import it or reject it with the
 *      original cell value.
 *   3. Preserve legacy ids for entities that external systems reference
 *      (calendar items, countdowns, aims, aim entries).
 *   4. Derive deterministic ids for everything else so re-import is
 *      idempotent.
 */

import {
  slugifyArea,
  uniqueSlug,
  trackerEntryId,
  noteItemId,
  healthEventId,
  foodEntryId,
  workDayId
} from './ids.js';
import {
  isEmpty,
  text,
  upper,
  num,
  int,
  flag,
  isoDate,
  isoStamp,
  clock,
  occurrence,
  isBlankRow,
  startsWithMarker
} from './values.js';
import { parseNoteCell } from '../domain/notes.js';

export const SCHEMA_VERSION = 1;
export const LEGACY_TIME_ZONE = 'Asia/Kolkata';

const NOTE_CATEGORIES = [
  ['positive', 1],
  ['improve', 2],
  ['common', 3],
  ['learned', 4],
  ['office', 5]
];

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/* ────────────────────────────────────────────────────────────────
   Context: rejects + deduplicated warnings
   ──────────────────────────────────────────────────────────────── */

export function createContext() {
  return {
    rejects: [],
    warnings: new Map()
  };
}

function reject(ctx, sheet, rowNumber, column, value, reason) {
  ctx.rejects.push({
    sheet,
    row: rowNumber,
    column,
    value: typeof value === 'string' ? value : JSON.stringify(value ?? null),
    reason
  });
}

function warn(ctx, code, message, detail) {
  const entry = ctx.warnings.get(code) || { code, message, count: 0, samples: [] };
  entry.count++;
  if (detail && entry.samples.length < 5) entry.samples.push(detail);
  ctx.warnings.set(code, entry);
}

export function warningList(ctx) {
  return [...ctx.warnings.values()];
}

/* ────────────────────────────────────────────────────────────────
   Bundle access
   ──────────────────────────────────────────────────────────────── */

function normalizeKey(name) {
  return String(name || '').trim().toUpperCase();
}

/**
 * Locate a sheet in the bundle. Accepts both shapes:
 *   { "MASTER DATA": { headers: [...], rows: [[...]] } }
 *   { "MASTER DATA": [[header...], [row...]] }
 */
export function findSheet(bundle, name) {
  const sheets = bundle && bundle.sheets;
  if (!sheets) return null;

  let raw = sheets[name];
  if (raw === undefined) {
    const wanted = normalizeKey(name);
    const key = Object.keys(sheets).find((k) => normalizeKey(k) === wanted);
    if (key !== undefined) raw = sheets[key];
  }
  if (raw === undefined || raw === null) return null;

  if (Array.isArray(raw)) {
    if (!raw.length) return { headers: [], rows: [] };
    return { headers: raw[0] || [], rows: raw.slice(1) };
  }

  return {
    headers: Array.isArray(raw.headers) ? raw.headers : [],
    rows: Array.isArray(raw.rows) ? raw.rows : []
  };
}

function cell(row, index) {
  return Array.isArray(row) ? row[index] : undefined;
}

function columnLetter(index) {
  let n = index + 1;
  let s = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/* ────────────────────────────────────────────────────────────────
   Tasks (MASTER DATA)
   ──────────────────────────────────────────────────────────────── */

export function importTasks(masterSheet, ctx, now) {
  const tasks = [];
  const byArea = new Map();
  const used = new Set();
  if (!masterSheet) return { tasks, byArea };

  masterSheet.rows.forEach((row, offset) => {
    const rowNumber = offset + 2;
    if (isBlankRow(row)) return;

    const area = text(cell(row, 2));
    if (!area) {
      // Section header rows (head only) are expected; anything else is a reject.
      if (text(cell(row, 0)) && !text(cell(row, 1))) return;
      reject(ctx, 'MASTER DATA', rowNumber, 'C', cell(row, 2), 'missing task name');
      return;
    }

    const areaKey = area.toLowerCase();
    if (byArea.has(areaKey)) {
      warn(ctx, 'duplicate-task-area', 'MASTER DATA contains the same task name twice; the first wins.', {
        row: rowNumber,
        area
      });
      return;
    }

    const id = uniqueSlug(slugifyArea(area), used);
    const task = {
      id,
      area,
      head: text(cell(row, 0)),
      sub_category: text(cell(row, 1)),
      planned_time: text(cell(row, 3)),
      alternate_days: text(cell(row, 4)),
      burn_calories: num(cell(row, 5), 0),
      reference: text(cell(row, 6)),
      archived: 0,
      sort_order: tasks.length,
      created_at: now,
      updated_at: now
    };
    tasks.push(task);
    byArea.set(areaKey, task);
  });

  return { tasks, byArea };
}

/* ────────────────────────────────────────────────────────────────
   Tracker (MASTER TRACKER) + archived tasks + day abandons
   ──────────────────────────────────────────────────────────────── */

const TRACKER_TYPES = new Set(['STATUS', 'PLAN', 'ACTUAL', 'REASON']);

export function importTracker(sheet, ctx, now, tasks, byArea) {
  const entries = [];
  const abandons = [];
  const seenEntry = new Set();
  const usedSlugs = new Set(tasks.map((t) => t.id));
  if (!sheet) return { entries, abandons, tasks };

  const header = sheet.rows.length ? sheet.headers : [];
  const dateColumns = [];
  for (let col = 5; col < header.length; col++) {
    const iso = isoDate(header[col]);
    if (iso) dateColumns.push({ col, iso });
    else if (!isEmpty(header[col])) {
      warn(ctx, 'tracker-bad-date-header', 'MASTER TRACKER has a date column that could not be parsed; it is ignored.', {
        column: columnLetter(col),
        value: String(header[col])
      });
    }
  }

  if (!dateColumns.length) {
    warn(ctx, 'tracker-no-date-columns', 'MASTER TRACKER has no parseable date columns.');
    return { entries, abandons, tasks };
  }

  let inArchive = false;

  sheet.rows.forEach((row, offset) => {
    const rowNumber = offset + 2;
    const first = text(cell(row, 0));

    if (first.includes('INACTIVE / ARCHIVED TASKS')) {
      inArchive = true;
      return;
    }

    if (startsWithMarker(first, '📊 ABANDONED REASON')) {
      dateColumns.forEach(({ col, iso }) => {
        const reason = text(cell(row, col));
        if (reason) abandons.push({ date: iso, reason, at: now });
      });
      return;
    }

    // Summary block and any other marker row is not task data.
    if (startsWithMarker(first, '📊')) return;
    if (isBlankRow(row)) return;

    const type = upper(cell(row, 3));
    if (!TRACKER_TYPES.has(type)) {
      if (text(cell(row, 2))) {
        warn(ctx, 'tracker-unknown-row-type', 'MASTER TRACKER row has an unknown Type and was skipped.', {
          row: rowNumber,
          type: String(cell(row, 3) || '')
        });
      }
      return;
    }

    if (type !== 'STATUS') return; // consumed by the STATUS row above it

    const area = text(cell(row, 2));
    if (!area) return;

    const rawHead = text(cell(row, 0));
    const archived = inArchive || rawHead.startsWith('🗄️');
    const head = rawHead.replace(/^🗄️\s*/, '');

    let task = byArea.get(area.toLowerCase());
    if (!task) {
      // Task exists in the tracker but not in MASTER DATA: usually an
      // archived task, or a task removed from the config sheet by hand.
      const id = uniqueSlug(slugifyArea(area), usedSlugs);
      task = {
        id,
        area,
        head,
        sub_category: text(cell(row, 1)),
        planned_time: '',
        alternate_days: text(cell(row, 4)),
        burn_calories: 0,
        reference: '',
        archived: archived ? 1 : 0,
        sort_order: tasks.length,
        created_at: now,
        updated_at: now
      };
      tasks.push(task);
      byArea.set(area.toLowerCase(), task);
      warn(ctx, 'tracker-task-not-in-master', 'Task found in MASTER TRACKER but not in MASTER DATA; created from tracker.', {
        row: rowNumber,
        area
      });
    } else if (archived && !task.archived) {
      task.archived = 1;
      task.updated_at = now;
    }

    // PLAN / ACTUAL / REASON live in the next up-to-3 rows with the same area.
    const extraRows = {};
    for (let k = 1; k <= 3; k++) {
      const next = sheet.rows[offset + k];
      if (!next) break;
      if (text(cell(next, 2)) !== area) break;
      const nextType = upper(cell(next, 3));
      if (nextType === 'PLAN' || nextType === 'ACTUAL' || nextType === 'REASON') {
        extraRows[nextType] = next;
      }
    }

    dateColumns.forEach(({ col, iso }) => {
      const status = upper(cell(row, col));
      const plan = extraRows.PLAN ? text(cell(extraRows.PLAN, col)) : '';
      const actual = extraRows.ACTUAL ? text(cell(extraRows.ACTUAL, col)) : '';
      const reason = extraRows.REASON ? text(cell(extraRows.REASON, col)) : '';

      if (!status && !plan && !actual && !reason) return;

      if (status && !['YES', 'NO', 'PARTIAL'].includes(status)) {
        warn(ctx, 'tracker-unknown-status', 'MASTER TRACKER contains a status other than YES/NO/PARTIAL.', {
          row: rowNumber,
          date: iso,
          status
        });
      }

      const key = `${task.id}|${iso}`;
      if (seenEntry.has(key)) {
        warn(ctx, 'tracker-duplicate-entry', 'Duplicate task/date row in MASTER TRACKER; the first wins.', {
          row: rowNumber,
          task: task.area,
          date: iso
        });
        return;
      }
      seenEntry.add(key);

      entries.push({
        id: trackerEntryId(task.id, iso),
        task_id: task.id,
        date: iso,
        status,
        planned_time: plan,
        actual_time: actual,
        reason,
        created_at: now,
        updated_at: now
      });
    });
  });

  return { entries, abandons, tasks };
}

/* ────────────────────────────────────────────────────────────────
   Work plan vs actual
   ──────────────────────────────────────────────────────────────── */

export function importWorkDays(sheet, ctx, now) {
  const rows = [];
  if (!sheet) return rows;
  const seen = new Set();

  sheet.rows.forEach((row, offset) => {
    const rowNumber = offset + 2;
    if (isBlankRow(row)) return;

    const rawDate = cell(row, 0);
    const iso = isoDate(rawDate);
    if (!iso) {
      reject(ctx, 'WORK PLAN VS ACTUAL', rowNumber, 'A', rawDate, 'unparseable date');
      return;
    }
    if (seen.has(iso)) {
      warn(ctx, 'work-duplicate-date', 'WORK PLAN VS ACTUAL has more than one row for the same date.', { row: rowNumber, date: iso });
      return;
    }
    seen.add(iso);

    const dayName = text(cell(row, 1)) || dayNameFor(iso);
    rows.push({
      id: workDayId(iso),
      date: iso,
      day_name: dayName,
      planned_report: text(cell(row, 2)),
      planned_occurrence: occurrence(cell(row, 3)),
      actual_report: text(cell(row, 4)),
      actual_occurrence: occurrence(cell(row, 5)),
      additional_report: text(cell(row, 6)),
      notes: text(cell(row, 7)),
      skipped: flag(cell(row, 8)),
      created_at: now,
      updated_at: now
    });
  });

  return rows;
}

function dayNameFor(iso) {
  const d = new Date(`${iso}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) ? '' : DAY_NAMES[d.getUTCDay()];
}

/* ────────────────────────────────────────────────────────────────
   Food catalogue + log
   ──────────────────────────────────────────────────────────────── */

export function importFoods(sheet, ctx, now) {
  const byName = new Map();
  if (!sheet) return [];

  sheet.rows.forEach((row, offset) => {
    const rowNumber = offset + 2;
    const name = text(cell(row, 1));
    if (!name) return; // blank or separator row
    if (byName.has(name)) {
      warn(ctx, 'food-duplicate-name', 'FOOD_CALORIES_DB has a duplicate food name; the last row wins.', { row: rowNumber, name });
    }
    // Same semantics as the migration writer (INSERT OR REPLACE): one row
    // per primary key, the last occurrence wins.
    byName.set(name, {
      name,
      meal_types: text(cell(row, 0)),
      category: text(cell(row, 2)),
      sub_category: text(cell(row, 3)),
      calories: num(cell(row, 5), 0),
      protein: num(cell(row, 6), 0),
      default_qty: num(cell(row, 7), 1),
      is_default: flag(cell(row, 8)),
      updated_at: now
    });
  });

  return [...byName.values()];
}

export function importFoodEntries(sheet, ctx, now) {
  const rows = [];
  if (!sheet) return rows;

  const counters = new Map();

  sheet.rows.forEach((row, offset) => {
    const rowNumber = offset + 2;
    if (isBlankRow(row)) return;

    const iso = isoDate(cell(row, 0));
    if (!iso) {
      reject(ctx, 'FOOD_LOG', rowNumber, 'A', cell(row, 0), 'unparseable date');
      return;
    }

    const position = counters.get(iso) || 0;
    counters.set(iso, position + 1);

    rows.push({
      id: foodEntryId(iso, position),
      date: iso,
      meal: text(cell(row, 1)),
      slot: text(cell(row, 2)) || 'main',
      main_food: text(cell(row, 3)),
      main_qty: num(cell(row, 4), 1),
      kolambu: text(cell(row, 5)),
      kolambu_qty: num(cell(row, 6), 1),
      side1: text(cell(row, 7)),
      side1_qty: num(cell(row, 8), 1),
      side2: text(cell(row, 9)),
      side2_qty: num(cell(row, 10), 1),
      time: clock(cell(row, 11)),
      calories: num(cell(row, 12), 0),
      protein: num(cell(row, 13), 0),
      sort_order: position,
      created_at: now,
      updated_at: now
    });
  });

  return rows;
}

/* ────────────────────────────────────────────────────────────────
   Nutrition
   ──────────────────────────────────────────────────────────────── */

export function importNutrition(sheet, ctx, now) {
  const byDate = new Map();
  if (!sheet) return [];

  sheet.rows.forEach((row, offset) => {
    const rowNumber = offset + 2;
    if (isBlankRow(row)) return;

    const iso = isoDate(cell(row, 0));
    if (!iso) {
      reject(ctx, 'NUTRITION_SUMMARY', rowNumber, 'A', cell(row, 0), 'unparseable date');
      return;
    }

    if (byDate.has(iso)) {
      warn(ctx, 'nutrition-duplicate-date', 'NUTRITION_SUMMARY has a duplicate date; the last row wins.', { row: rowNumber, date: iso });
    }
    // One row per primary key, like the migration writer's INSERT OR REPLACE.
    byDate.set(iso, {
      date: iso,
      target: num(cell(row, 1), 2300),
      food_consumed: num(cell(row, 2), 0),
      food_deficit: num(cell(row, 3), 0),
      workout_burn: num(cell(row, 4), 0),
      total_deficit: num(cell(row, 5), 0),
      status: text(cell(row, 6)),
      watch_burn: num(cell(row, 7), 0),
      updated_at: now
    });
  });

  return [...byDate.values()];
}

/* ────────────────────────────────────────────────────────────────
   Health
   ──────────────────────────────────────────────────────────────── */

const HEALTH_TARGET_FALLBACK = {
  water_target: 12,
  break_target: 15,
  hair_target: 2,
  face_target: 2,
  teeth_target: 2
};

export function importHealthDays(sheet, ctx, now) {
  const rows = [];
  if (!sheet) return rows;

  sheet.rows.forEach((row, offset) => {
    const rowNumber = offset + 2;
    if (isBlankRow(row)) return;

    const iso = isoDate(cell(row, 0));
    if (!iso) {
      reject(ctx, 'HEALTH_HABITS', rowNumber, 'A', cell(row, 0), 'unparseable date');
      return;
    }

    const targets = {
      water_target: int(cell(row, 6), 0) || HEALTH_TARGET_FALLBACK.water_target,
      break_target: int(cell(row, 7), 0) || HEALTH_TARGET_FALLBACK.break_target,
      hair_target: int(cell(row, 8), 0) || HEALTH_TARGET_FALLBACK.hair_target,
      face_target: int(cell(row, 9), 0) || HEALTH_TARGET_FALLBACK.face_target,
      teeth_target: int(cell(row, 10), 0) || HEALTH_TARGET_FALLBACK.teeth_target
    };

    if (targets.water_target !== 27 || targets.break_target !== 9) {
      warn(ctx, 'health-target-mismatch', 'Stored health targets differ from the UI defaults (water 27, break 9). Historical values are preserved; product defaults live in settings.', {
        date: iso,
        water_target: targets.water_target,
        break_target: targets.break_target
      });
    }

    rows.push({
      date: iso,
      water: int(cell(row, 1), 0),
      break_count: int(cell(row, 2), 0),
      hair: int(cell(row, 3), 0),
      face: int(cell(row, 4), 0),
      teeth: int(cell(row, 5), 0),
      ...targets,
      cycling_m: num(cell(row, 12), 0),
      cycling_e: num(cell(row, 13), 0),
      skipping: num(cell(row, 14), 0),
      steps: int(cell(row, 15), 0),
      saved_at: isoStamp(cell(row, 11))
    });
  });

  return rows;
}

export function importHealthEvents(sheet, ctx, now) {
  const rows = [];
  if (!sheet) return rows;
  const occurrences = new Map();

  sheet.rows.forEach((row, offset) => {
    const rowNumber = offset + 2;
    if (isBlankRow(row)) return;

    const at = isoStamp(cell(row, 0));
    const iso = isoDate(cell(row, 1)) || (at ? at.slice(0, 10) : '');
    const type = upper(cell(row, 2));

    if (!iso) {
      reject(ctx, 'HEALTH_LOG', rowNumber, 'B', cell(row, 1), 'unparseable date');
      return;
    }
    if (!type) {
      reject(ctx, 'HEALTH_LOG', rowNumber, 'C', cell(row, 2), 'missing event type');
      return;
    }

    // Row numbers shift when the sheet is sorted or rows are added, so
    // the id is derived from the event itself plus a per-key occurrence.
    const key = `${at}|${type}`;
    const occurrence = occurrences.get(key) || 0;
    occurrences.set(key, occurrence + 1);

    rows.push({
      id: healthEventId(at || `row${rowNumber}`, type, occurrence),
      at: at || now,
      date: iso,
      type,
      value: num(cell(row, 3), 1),
      source: text(cell(row, 4))
    });
  });

  return rows;
}

/* ────────────────────────────────────────────────────────────────
   Notes
   ──────────────────────────────────────────────────────────────── */

export function importNotes(sheet, ctx, now) {
  const rows = [];
  if (!sheet) return rows;
  const seenDates = new Set();

  sheet.rows.forEach((row, offset) => {
    const rowNumber = offset + 2;
    if (isBlankRow(row)) return;

    const iso = isoDate(cell(row, 0));
    if (!iso) {
      reject(ctx, 'EVERYDAY_NOTES', rowNumber, 'A', cell(row, 0), 'unparseable date');
      return;
    }
    if (seenDates.has(iso)) {
      warn(ctx, 'notes-duplicate-date', 'EVERYDAY_NOTES has more than one row for the same date; the first wins.', { row: rowNumber, date: iso });
      return;
    }
    seenDates.add(iso);

    const savedAt = isoStamp(cell(row, 6)) || now;

    NOTE_CATEGORIES.forEach(([category, column]) => {
      parseNoteCell(cell(row, column)).forEach((item, position) => {
        rows.push({
          id: noteItemId(iso, category, position),
          date: iso,
          category,
          position,
          text: item.text,
          status: item.status,
          created_at: savedAt,
          updated_at: savedAt
        });
      });
    });
  });

  return rows;
}

/* ────────────────────────────────────────────────────────────────
   Calendar items
   ──────────────────────────────────────────────────────────────── */

export function importCalendarItems(sheet, ctx, now) {
  const rows = [];
  if (!sheet) return rows;

  sheet.rows.forEach((row, offset) => {
    const rowNumber = offset + 2;
    if (isBlankRow(row)) return;

    const id = text(cell(row, 0));
    if (!id) {
      reject(ctx, 'CALENDAR_ITEMS', rowNumber, 'A', cell(row, 0), 'missing id');
      return;
    }

    const rawDate = cell(row, 2);
    const iso = isoDate(rawDate);
    if (!iso && !isEmpty(rawDate)) {
      warn(ctx, 'calendar-bad-date', 'Calendar item has an unparseable date; it is imported with an empty date.', { row: rowNumber, id, value: String(rawDate) });
    }

    const month = int(cell(row, 4), 0);
    const day = int(cell(row, 5), 0);

    rows.push({
      id,
      type: text(cell(row, 1)) || 'reminder',
      date: iso,
      time: clock(cell(row, 3)),
      month: month > 0 ? month : null,
      day: day > 0 ? day : null,
      title: text(cell(row, 6)),
      notes: text(cell(row, 7)),
      remind_min: int(cell(row, 8), 0) || 15,
      status: text(cell(row, 9)),
      last_year: int(cell(row, 10), 0),
      event_id: text(cell(row, 11)),
      updated_at: isoStamp(cell(row, 12)) || now
    });
  });

  return rows;
}

/* ────────────────────────────────────────────────────────────────
   Countdowns + aims
   ──────────────────────────────────────────────────────────────── */

export function importCountdowns(sheet, ctx, now) {
  const rows = [];
  if (!sheet) return rows;

  sheet.rows.forEach((row, offset) => {
    const rowNumber = offset + 2;
    if (isBlankRow(row)) return;

    const id = text(cell(row, 0));
    if (!id) {
      reject(ctx, 'COUNTDOWNS', rowNumber, 'A', cell(row, 0), 'missing id');
      return;
    }

    const rawDeadline = cell(row, 3);
    const deadline = isoDate(rawDeadline);
    if (!deadline && !isEmpty(rawDeadline)) {
      reject(ctx, 'COUNTDOWNS', rowNumber, 'D', rawDeadline, 'unparseable deadline');
      return;
    }

    const createdAt = isoStamp(cell(row, 6)) || now;

    rows.push({
      id,
      emoji: text(cell(row, 1)),
      title: text(cell(row, 2)),
      deadline,
      notes: text(cell(row, 4)),
      status: text(cell(row, 5)),
      created_at: createdAt,
      updated_at: isoStamp(cell(row, 7)) || createdAt
    });
  });

  return rows;
}

export function importAims(sheet, ctx, now, countdowns) {
  const rows = [];
  if (!sheet) return rows;

  // Legacy join was by title. Keep that resolution once, at migration
  // time, and store a real foreign key from then on.
  const byTitle = new Map();
  countdowns.forEach((cd) => {
    const key = cd.title.trim();
    if (!key) return;
    if (byTitle.has(key)) {
      warn(ctx, 'countdown-duplicate-title', 'Two countdowns share a title; aims link to the first one.', { title: key });
      return;
    }
    byTitle.set(key, cd.id);
  });

  sheet.rows.forEach((row, offset) => {
    const rowNumber = offset + 2;
    if (isBlankRow(row)) return;

    const id = text(cell(row, 0));
    if (!id) {
      reject(ctx, 'AIMS', rowNumber, 'A', cell(row, 0), 'missing id');
      return;
    }

    const title = text(cell(row, 2));
    const countdownId = byTitle.get(title) || null;

    rows.push({
      id,
      emoji: text(cell(row, 1)),
      title,
      notes: text(cell(row, 3)),
      start_date: isoDate(cell(row, 4)),
      countdown_id: countdownId,
      created_at: isoStamp(cell(row, 5)) || now,
      updated_at: isoStamp(cell(row, 5)) || now
    });
  });

  return rows;
}

export function importAimEntries(sheet, ctx, now, aims) {
  const rows = [];
  if (!sheet) return rows;

  const aimIds = new Set(aims.map((a) => a.id));

  sheet.rows.forEach((row, offset) => {
    const rowNumber = offset + 2;
    if (isBlankRow(row)) return;

    const id = text(cell(row, 0));
    const aimId = text(cell(row, 1));
    if (!id) {
      reject(ctx, 'AIM_ENTRIES', rowNumber, 'A', cell(row, 0), 'missing id');
      return;
    }
    if (!aimId || !aimIds.has(aimId)) {
      reject(ctx, 'AIM_ENTRIES', rowNumber, 'B', cell(row, 1), 'unknown aim_id');
      return;
    }

    const rawDate = cell(row, 2);
    const iso = isoDate(rawDate);
    if (!iso && !isEmpty(rawDate)) {
      reject(ctx, 'AIM_ENTRIES', rowNumber, 'C', rawDate, 'unparseable date');
      return;
    }

    rows.push({
      id,
      aim_id: aimId,
      date: iso,
      type: text(cell(row, 3)) || 'step',
      text: text(cell(row, 4)),
      created_at: isoStamp(cell(row, 5)) || now,
      updated_at: isoStamp(cell(row, 5)) || now
    });
  });

  return rows;
}

/* ────────────────────────────────────────────────────────────────
   Streak + time skips
   ──────────────────────────────────────────────────────────────── */

export function importStreakOverrides(sheet, ctx, now) {
  const rows = [];
  if (!sheet) return rows;

  sheet.rows.forEach((row, offset) => {
    const rowNumber = offset + 2;
    if (isBlankRow(row)) return;

    const iso = isoDate(cell(row, 0));
    if (!iso) {
      reject(ctx, 'STREAK_LOG', rowNumber, 'A', cell(row, 0), 'unparseable date');
      return;
    }

    rows.push({
      date: iso,
      manual: upper(cell(row, 1)),
      at: isoStamp(cell(row, 2)) || now
    });
  });

  return rows;
}

export function importTimeSkips(sheet, ctx, now) {
  const rows = [];
  if (!sheet) return rows;

  sheet.rows.forEach((row, offset) => {
    const rowNumber = offset + 2;
    if (isBlankRow(row)) return;

    const id = text(cell(row, 0));
    if (!id) {
      reject(ctx, 'TIME_SKIPS', rowNumber, 'A', cell(row, 0), 'missing id');
      return;
    }

    const rawDate = cell(row, 1);
    const iso = isoDate(rawDate);
    if (!iso) {
      reject(ctx, 'TIME_SKIPS', rowNumber, 'B', rawDate, 'unparseable date');
      return;
    }

    rows.push({
      id,
      date: iso,
      from_time: clock(cell(row, 2)),
      to_time: clock(cell(row, 3)),
      title: text(cell(row, 4)),
      notes: text(cell(row, 5)),
      created_at: isoStamp(cell(row, 6)) || now
    });
  });

  return rows;
}

/* ────────────────────────────────────────────────────────────────
   Settings
   ──────────────────────────────────────────────────────────────── */

export function buildSettings(bundle, now) {
  const meta = (bundle && bundle.meta) || {};
  const entries = {
    schema_version: String(SCHEMA_VERSION),
    'week.mode': 'legacy',
    'nutrition.target_calories': '2300',
    'health.water_target': '27',
    'health.break_target': '9',
    'health.hair_target': '2',
    'health.face_target': '2',
    'health.teeth_target': '2',
    timezone: meta.timeZone || LEGACY_TIME_ZONE,
    'migration.source': 'google-sheets',
    'migration.exported_at': meta.exportedAt || '',
    'migration.imported_at': now
  };

  return Object.entries(entries).map(([key, value]) => ({
    key,
    value: String(value),
    updated_at: now
  }));
}

/* ────────────────────────────────────────────────────────────────
   Orchestrator
   ──────────────────────────────────────────────────────────────── */

export function importBundle(bundle, options = {}) {
  const now = options.now || new Date().toISOString();
  const ctx = createContext();

  const taskResult = importTasks(findSheet(bundle, 'MASTER DATA'), ctx, now);
  const tasks = taskResult.tasks;
  const byArea = taskResult.byArea;

  const trackerResult = importTracker(
    findSheet(bundle, 'MASTER TRACKER'),
    ctx,
    now,
    tasks,
    byArea
  );

  const countdowns = importCountdowns(findSheet(bundle, 'COUNTDOWNS'), ctx, now);
  const aims = importAims(findSheet(bundle, 'AIMS'), ctx, now, countdowns);

  const tables = {
    settings: buildSettings(bundle, now),
    tasks: trackerResult.tasks,
    tracker_entries: trackerResult.entries,
    day_abandons: trackerResult.abandons,
    work_days: importWorkDays(findSheet(bundle, 'WORK PLAN VS ACTUAL'), ctx, now),
    foods: importFoods(findSheet(bundle, 'FOOD_CALORIES_DB'), ctx, now),
    food_entries: importFoodEntries(findSheet(bundle, 'FOOD_LOG'), ctx, now),
    nutrition_days: importNutrition(findSheet(bundle, 'NUTRITION_SUMMARY'), ctx, now),
    health_days: importHealthDays(findSheet(bundle, 'HEALTH_HABITS'), ctx, now),
    health_events: importHealthEvents(findSheet(bundle, 'HEALTH_LOG'), ctx, now),
    note_items: importNotes(findSheet(bundle, 'EVERYDAY_NOTES'), ctx, now),
    calendar_items: importCalendarItems(findSheet(bundle, 'CALENDAR_ITEMS'), ctx, now),
    countdowns,
    aims,
    aim_entries: importAimEntries(findSheet(bundle, 'AIM_ENTRIES'), ctx, now, aims),
    streak_overrides: importStreakOverrides(findSheet(bundle, 'STREAK_LOG'), ctx, now),
    time_skips: importTimeSkips(findSheet(bundle, 'TIME_SKIPS'), ctx, now)
  };

  const stats = {};
  for (const [name, rows] of Object.entries(tables)) stats[name] = rows.length;

  return {
    meta: {
      bundleMeta: (bundle && bundle.meta) || {},
      generatedAt: now,
      schemaVersion: SCHEMA_VERSION
    },
    tables,
    stats,
    rejects: ctx.rejects,
    warnings: warningList(ctx)
  };
}
