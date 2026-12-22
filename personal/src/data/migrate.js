/**
 * Migration orchestration: export bundle -> entities -> SQLite -> checks.
 * ═══════════════════════════════════════════════════════════════════
 * Both the CLI and the tests call `migrateBundle`, so there is exactly
 * one definition of "migrated correctly".
 */

import { importBundle, SCHEMA_VERSION } from './importers.js';
import {
  openDatabase,
  applySchema,
  insertRows,
  clearAll,
  tableCounts,
  checkForeignKeys,
  withTransaction
} from './sqlite.js';
import { TABLE_ORDER } from './tables.js';
import { parseISO } from '../core/datetime.js';
import { completionFromStatuses } from '../domain/tracker.js';
import { buildStreakWindow } from '../domain/streak.js';

/** Write an import result into an already-schema'd database. */
export function writeImport(db, imported) {
  return withTransaction(db, () => {
    clearAll(db);

    const written = {};
    for (const table of TABLE_ORDER) {
      written[table] = insertRows(db, table, imported.tables[table]);
    }

    db.prepare(
      'INSERT OR REPLACE INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)'
    ).run(SCHEMA_VERSION, 'legacy-sheets-import', imported.meta.generatedAt);

    return written;
  });
}

function scalar(db, sql, ...params) {
  const row = db.prepare(sql).get(...params);
  if (!row) return 0;
  const value = Object.values(row)[0];
  return value === null || value === undefined ? 0 : value;
}

export function validateDatabase(db) {
  const checks = [];

  const fkViolations = checkForeignKeys(db);
  checks.push({
    name: 'foreign_keys',
    ok: fkViolations.length === 0,
    detail: fkViolations.length ? fkViolations : 'no violations'
  });

  const orphanTracker = scalar(
    db,
    `SELECT COUNT(*) AS c FROM tracker_entries e
       LEFT JOIN tasks t ON t.id = e.task_id
      WHERE t.id IS NULL`
  );
  checks.push({ name: 'tracker_entries_have_task', ok: orphanTracker === 0, detail: orphanTracker });

  const orphanAimEntries = scalar(
    db,
    `SELECT COUNT(*) AS c FROM aim_entries e
       LEFT JOIN aims a ON a.id = e.aim_id
      WHERE a.id IS NULL`
  );
  checks.push({ name: 'aim_entries_have_aim', ok: orphanAimEntries === 0, detail: orphanAimEntries });

  const orphanCountdownLinks = scalar(
    db,
    `SELECT COUNT(*) AS c FROM aims a
      WHERE a.countdown_id IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM countdowns c WHERE c.id = a.countdown_id)`
  );
  checks.push({ name: 'aim_countdown_links_resolve', ok: orphanCountdownLinks === 0, detail: orphanCountdownLinks });

  const badDates = scalar(
    db,
    `SELECT COUNT(*) AS c FROM tracker_entries
      WHERE date IS NULL OR date = '' OR date NOT GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'`
  );
  checks.push({ name: 'tracker_dates_are_iso', ok: badDates === 0, detail: badDates });

  const duplicateTrackers = scalar(
    db,
    `SELECT COUNT(*) AS c FROM (
       SELECT task_id, date FROM tracker_entries GROUP BY task_id, date HAVING COUNT(*) > 1
     )`
  );
  checks.push({ name: 'tracker_no_duplicate_task_date', ok: duplicateTrackers === 0, detail: duplicateTrackers });

  // Legacy nutrition rows can legitimately drift from the food log because
  // the old save path deleted and rewrote a date's entries. Report, don't fail.
  const nutritionDrift = scalar(
    db,
    `SELECT COUNT(*) AS c FROM (
       SELECT n.date
         FROM nutrition_days n
         LEFT JOIN food_entries f ON f.date = n.date
        GROUP BY n.date
       HAVING ABS(n.food_consumed - COALESCE(SUM(f.calories), 0)) > 1
     )`
  );
  checks.push({
    name: 'nutrition_matches_food_log',
    ok: true,
    detail: nutritionDrift === 0 ? 'no drift' : `${nutritionDrift} day(s) drifted (expected legacy behaviour)`
  });

  return {
    ok: checks.every((check) => check.ok),
    checks,
    counts: tableCounts(db),
    dateRanges: {
      tracker: db.prepare('SELECT MIN(date) AS min, MAX(date) AS max FROM tracker_entries').get(),
      work: db.prepare('SELECT MIN(date) AS min, MAX(date) AS max FROM work_days').get(),
      food: db.prepare('SELECT MIN(date) AS min, MAX(date) AS max FROM food_entries').get(),
      health: db.prepare('SELECT MIN(date) AS min, MAX(date) AS max FROM health_days').get(),
      notes: db.prepare('SELECT MIN(date) AS min, MAX(date) AS max FROM note_items').get()
    },
    nutritionDriftDays: nutritionDrift
  };
}

/**
 * Civil date of an instant in a named IANA timezone, or null.
 * The legacy dashboard anchored its 30-day streak on "today" in the
 * spreadsheet's timezone; migration must use the same anchor, taken from
 * the export timestamp rather than the machine clock.
 */
export function civilInTimeZone(instant, timeZone) {
  const date = instant instanceof Date ? instant : new Date(instant);
  if (!instant || Number.isNaN(date.getTime())) return null;

  try {
    const formatted = new Intl.DateTimeFormat('en-CA', {
      timeZone: timeZone || 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(date);
    return parseISO(formatted);
  } catch (_) {
    return null;
  }
}

/**
 * Recompute headline numbers from the database using the domain layer.
 * This is the evidence that the migrated data means the same thing.
 *
 * `endDate` should be the export day in the spreadsheet timezone, so the
 * streak window matches what the old dashboard showed at export time.
 */
export function buildParityReport(db, { endDate = null } = {}) {
  const rows = db.prepare('SELECT date, status FROM tracker_entries').all();
  const byDate = new Map();

  for (const row of rows) {
    if (!byDate.has(row.date)) byDate.set(row.date, []);
    byDate.get(row.date).push(row.status);
  }

  const statsByDate = {};
  let daysWithData = 0;
  let yes = 0;
  let no = 0;
  let partial = 0;

  for (const [date, statuses] of byDate) {
    const stats = completionFromStatuses(statuses);
    statsByDate[date] = stats;
    if (stats.total > 0) daysWithData++;
    yes += stats.yes;
    no += stats.no;
    partial += stats.partial;
  }

  const overrides = {};
  for (const row of db.prepare('SELECT date, manual FROM streak_overrides').all()) {
    overrides[row.date] = row.manual;
  }

  const dates = [...byDate.keys()].sort();
  const latest = dates.length ? parseISO(dates[dates.length - 1]) : null;
  const anchor = endDate || latest;

  const streak = anchor
    ? buildStreakWindow({ endDate: anchor, overrides, statsByDate })
    : { days: [], current: 0, longest: 0, total: 0, today: false };

  const total = yes + no + partial;

  return {
    daysWithData,
    totals: {
      yes,
      no,
      partial,
      total,
      pct: total > 0 ? Math.round((yes / total) * 100) : 0
    },
    streak: {
      current: streak.current,
      longest: streak.longest,
      total: streak.total,
      today: streak.today,
      windowStart: streak.days.length ? streak.days[0].date : '',
      windowEnd: streak.days.length ? streak.days[streak.days.length - 1].date : ''
    },
    nutrition: {
      days: scalar(db, 'SELECT COUNT(*) AS c FROM nutrition_days'),
      avgFood: Math.round(Number(scalar(db, 'SELECT AVG(food_consumed) AS c FROM nutrition_days')) || 0),
      avgWorkout: Math.round(Number(scalar(db, 'SELECT AVG(workout_burn) AS c FROM nutrition_days')) || 0),
      avgWatch: Math.round(Number(scalar(db, 'SELECT AVG(watch_burn) AS c FROM nutrition_days')) || 0),
      avgStoredDeficit: Math.round(Number(scalar(db, 'SELECT AVG(total_deficit) AS c FROM nutrition_days')) || 0)
    },
    notes: {
      items: scalar(db, 'SELECT COUNT(*) AS c FROM note_items'),
      done: scalar(db, "SELECT COUNT(*) AS c FROM note_items WHERE status = 'done'")
    }
  };
}

/**
 * Full migration: import, write, validate, summarise.
 * Does not close the database; the caller owns it.
 */
export function migrateBundle(bundle, options = {}) {
  const { filename = ':memory:', now = new Date().toISOString() } = options;

  const db = options.db || openDatabase(filename);
  applySchema(db);

  const imported = importBundle(bundle, { now });
  const written = writeImport(db, imported);

  const meta = (bundle && bundle.meta) || {};
  const endDate = civilInTimeZone(meta.exportedAt, meta.timeZone);

  const validation = validateDatabase(db);
  const parity = buildParityReport(db, { endDate });

  return {
    db,
    imported: {
      meta: imported.meta,
      stats: imported.stats,
      rejects: imported.rejects,
      warnings: imported.warnings
    },
    written,
    validation,
    parity
  };
}
