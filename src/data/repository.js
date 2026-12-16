/**
 * Repository: the only interface the UI uses to read or write data.
 * ═══════════════════════════════════════════════════════════════════
 * Driver-agnostic. It only needs a connection with `prepare()`,
 * `exec()` and statements exposing `all/get/run`, which is what
 * `node:sqlite`, wa-sqlite and Capacitor SQLite adapters all provide.
 * That is why this file never imports `node:sqlite`.
 *
 * Rules
 * -----
 *   - Every method returns plain objects (no driver-specific rows
 *     leaking past this boundary beyond their null prototype).
 *   - Writes set `updated_at`; ids are deterministic (src/data/ids.js).
 *   - Multi-table writes run in a transaction.
 *   - Derived values (completion, streak, nutrition totals) are computed
 *     by src/domain/*, never duplicated here.
 */

import { TABLE_COLUMNS } from './tables.js';
import {
  trackerEntryId,
  noteItemId,
  foodEntryId,
  workDayId,
  makeId
} from './ids.js';
import { exportBundle as buildExportBundle, exportJSON as buildExportJSON } from './export.js';
import { completionFromStatuses, completionByHead } from '../domain/tracker.js';
import { buildStreakWindow } from '../domain/streak.js';
import { nutritionDay, sumFoodEntries } from '../domain/nutrition.js';
import { noteProgress, serializeNoteItems, NOTE_STATUSES } from '../domain/notes.js';
import { parseISO, toISO, todayCivil } from '../core/datetime.js';

const NOTE_CATEGORIES = ['positive', 'improve', 'common', 'learned', 'office'];

const HEALTH_FIELDS = [
  'water', 'break_count', 'hair', 'face', 'teeth',
  'water_target', 'break_target', 'hair_target', 'face_target', 'teeth_target',
  'cycling_m', 'cycling_e', 'skipping', 'steps'
];

function normalizeValue(value) {
  if (value === undefined) return null;
  if (value === true) return 1;
  if (value === false) return 0;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'number' && !Number.isFinite(value)) return 0;
  return value;
}

function upsert(db, table, row) {
  const columns = TABLE_COLUMNS[table];
  if (!columns) throw new Error(`Unknown table: ${table}`);
  const sql = `INSERT OR REPLACE INTO ${table} (${columns.join(', ')}) VALUES (${columns
    .map(() => '?')
    .join(', ')})`;
  db.prepare(sql).run(...columns.map((column) => normalizeValue(row[column])));
}

function run(db, sql, ...params) {
  return db.prepare(sql).run(...params);
}

function all(db, sql, ...params) {
  return db.prepare(sql).all(...params);
}

function get(db, sql, ...params) {
  return db.prepare(sql).get(...params) || null;
}

function transaction(db, fn) {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch (_) { /* already rolled back */ }
    throw error;
  }
}

/** Strip the null prototype so callers can spread/compare rows normally. */
function plain(row) {
  return row ? { ...row } : row;
}

export function createRepository(db, options = {}) {
  const clock = typeof options.now === 'function'
    ? options.now
    : () => options.now || new Date().toISOString();
  const now = () => clock();

  const repo = {
    db,

    /* ── settings ─────────────────────────────────────────────── */

    setting(key, fallback = '') {
      const row = get(db, 'SELECT value FROM settings WHERE key = ?', key);
      return row ? row.value : fallback;
    },

    settingNumber(key, fallback = 0) {
      const n = Number(repo.setting(key, String(fallback)));
      return Number.isFinite(n) ? n : fallback;
    },

    setSetting(key, value) {
      upsert(db, 'settings', { key, value: String(value ?? ''), updated_at: now() });
    },

    settings() {
      const out = {};
      for (const row of all(db, 'SELECT key, value FROM settings ORDER BY key')) out[row.key] = row.value;
      return out;
    },

    /* ── tasks ────────────────────────────────────────────────── */

    tasks({ archived = false } = {}) {
      return all(
        db,
        'SELECT * FROM tasks WHERE archived = ? ORDER BY sort_order, area',
        archived ? 1 : 0
      ).map(plain);
    },

    task(id) {
      return plain(get(db, 'SELECT * FROM tasks WHERE id = ?', id));
    },

    saveTask(task) {
      if (!task || !task.id) throw new Error('saveTask needs an id');
      const existing = repo.task(task.id) || {};
      const row = {
        area: '', head: '', sub_category: '', planned_time: '', alternate_days: '',
        reference: '', burn_calories: 0, archived: 0, sort_order: 0,
        ...existing,
        ...task,
        created_at: existing.created_at || now(),
        updated_at: now()
      };
      upsert(db, 'tasks', row);
      return repo.task(row.id);
    },

    setArchived(id, archived) {
      run(db, 'UPDATE tasks SET archived = ?, updated_at = ? WHERE id = ?', archived ? 1 : 0, now(), id);
    },

    deleteTask(id) {
      transaction(db, () => {
        run(db, 'DELETE FROM tracker_entries WHERE task_id = ?', id);
        run(db, 'DELETE FROM tasks WHERE id = ?', id);
      });
    },

    /* ── tracker ─────────────────────────────────────────────── */

    entriesForDate(iso) {
      return all(
        db,
        `SELECT e.*, t.area, t.head, t.sub_category, t.sort_order, t.archived,
                t.planned_time AS task_planned_time
           FROM tracker_entries e
           JOIN tasks t ON t.id = e.task_id
          WHERE e.date = ?
          ORDER BY t.sort_order, t.area`,
        iso
      ).map(plain);
    },

    entry(iso, taskId) {
      return plain(get(
        db,
        'SELECT * FROM tracker_entries WHERE date = ? AND task_id = ?',
        iso,
        taskId
      ));
    },

    /**
     * Create/update one day's entry. An entry whose four fields are all
     * blank is deleted instead of stored, so blank columns do not
     * inflate completion totals.
     */
    saveEntry(iso, taskId, patch = {}) {
      const existing = repo.entry(iso, taskId) || {};
      const status = String(patch.status ?? existing.status ?? '').trim().toUpperCase();
      const row = {
        id: trackerEntryId(taskId, iso),
        task_id: taskId,
        date: iso,
        status,
        planned_time: String(patch.planned_time ?? existing.planned_time ?? '').trim(),
        actual_time: String(patch.actual_time ?? existing.actual_time ?? '').trim(),
        reason: String(patch.reason ?? existing.reason ?? '').trim(),
        created_at: existing.created_at || now(),
        updated_at: now()
      };

      if (!row.status && !row.planned_time && !row.actual_time && !row.reason) {
        repo.deleteEntry(iso, taskId);
        return null;
      }

      upsert(db, 'tracker_entries', row);
      return plain(row);
    },

    deleteEntry(iso, taskId) {
      run(db, 'DELETE FROM tracker_entries WHERE date = ? AND task_id = ?', iso, taskId);
    },

    completion(iso) {
      return completionFromStatuses(repo.entriesForDate(iso));
    },

    completionByHead(iso) {
      const tasks = new Map(all(db, 'SELECT id, head FROM tasks').map((t) => [t.id, plain(t)]));
      return completionByHead(repo.entriesForDate(iso), tasks);
    },

    /* ── abandoned days ─────────────────────────────────────── */

    abandon(iso) {
      return plain(get(db, 'SELECT * FROM day_abandons WHERE date = ?', iso));
    },

    setAbandon(iso, reason) {
      upsert(db, 'day_abandons', { date: iso, reason: String(reason || '').trim(), at: now() });
    },

    clearAbandon(iso) {
      run(db, 'DELETE FROM day_abandons WHERE date = ?', iso);
    },

    /**
     * Legacy `abandonDay`: record the reason and mark every active task
     * NO for that day. Health defaults are passed in by the caller
     * because they are a UI policy, not a storage rule.
     */
    abandonDay(iso, reason, { health = null } = {}) {
      return transaction(db, () => {
        repo.setAbandon(iso, reason);
        for (const task of repo.tasks()) {
          repo.saveEntry(iso, task.id, { status: 'NO' });
        }
        if (health) repo.saveHealth(iso, health);
        return repo.abandon(iso);
      });
    },

    /* ── health ─────────────────────────────────────────────── */

    healthDefaults() {
      return {
        water_target: repo.settingNumber('health.water_target', 27),
        break_target: repo.settingNumber('health.break_target', 9),
        hair_target: repo.settingNumber('health.hair_target', 2),
        face_target: repo.settingNumber('health.face_target', 2),
        teeth_target: repo.settingNumber('health.teeth_target', 2)
      };
    },

    health(iso) {
      const row = plain(get(db, 'SELECT * FROM health_days WHERE date = ?', iso));
      if (row) return row;
      return {
        date: iso,
        water: 0, break_count: 0, hair: 0, face: 0, teeth: 0,
        ...repo.healthDefaults(),
        cycling_m: 0, cycling_e: 0, skipping: 0, steps: 0,
        saved_at: ''
      };
    },

    saveHealth(iso, values = {}) {
      const existing = plain(get(db, 'SELECT * FROM health_days WHERE date = ?', iso)) || {};
      const row = {
        date: iso,
        water: 0, break_count: 0, hair: 0, face: 0, teeth: 0,
        ...repo.healthDefaults(),
        cycling_m: 0, cycling_e: 0, skipping: 0, steps: 0,
        ...existing,
        saved_at: now()
      };
      for (const field of HEALTH_FIELDS) {
        if (values[field] !== undefined) row[field] = values[field];
      }
      upsert(db, 'health_days', row);
      return plain(row);
    },

    /* ── notes ──────────────────────────────────────────────── */

    notes(iso) {
      const grouped = {};
      for (const category of NOTE_CATEGORIES) grouped[category] = [];
      for (const row of all(
        db,
        'SELECT * FROM note_items WHERE date = ? ORDER BY category, position',
        iso
      )) {
        if (!grouped[row.category]) grouped[row.category] = [];
        grouped[row.category].push(plain(row));
      }
      return grouped;
    },

    notesProgress(iso) {
      const grouped = repo.notes(iso);
      const out = {};
      for (const category of Object.keys(grouped)) out[category] = noteProgress(grouped[category]);
      return out;
    },

    /** Replace one category for one date. Empty text items are dropped. */
    saveNotes(iso, category, items) {
      if (!NOTE_CATEGORIES.includes(category)) throw new Error(`Unknown note category: ${category}`);
      const list = (items || []).filter(
        (item) => item && String(item.text || '').trim() !== ''
      );

      return transaction(db, () => {
        run(db, 'DELETE FROM note_items WHERE date = ? AND category = ?', iso, category);
        list.forEach((item, position) => {
          const status = NOTE_STATUSES.includes(item.status) ? item.status : '';
          upsert(db, 'note_items', {
            id: noteItemId(iso, category, position),
            date: iso,
            category,
            position,
            text: String(item.text).trim(),
            status,
            created_at: item.created_at || now(),
            updated_at: now()
          });
        });
        return repo.notes(iso)[category];
      });
    },

    /** Legacy cell text for one category (round-trip/export helper). */
    notesCell(iso, category) {
      return serializeNoteItems(repo.notes(iso)[category] || []);
    },

    /* ── food ──────────────────────────────────────────────── */

    foods() {
      return all(db, 'SELECT * FROM foods ORDER BY name').map(plain);
    },

    food(name) {
      return plain(get(db, 'SELECT * FROM foods WHERE name = ?', name));
    },

    saveFood(food) {
      if (!food || !food.name) throw new Error('saveFood needs a name');
      const existing = repo.food(food.name) || {};
      const row = {
        meal_types: '', category: '', sub_category: '', calories: 0, protein: 0,
        default_qty: 1, is_default: 0,
        ...existing,
        ...food,
        updated_at: now()
      };
      upsert(db, 'foods', row);
      return repo.food(row.name);
    },

    deleteFood(name) {
      run(db, 'DELETE FROM foods WHERE name = ?', name);
    },

    foodEntries(iso) {
      return all(
        db,
        'SELECT * FROM food_entries WHERE date = ? ORDER BY sort_order, id',
        iso
      ).map(plain);
    },

    addFoodEntry(entry) {
      if (!entry || !entry.date) throw new Error('addFoodEntry needs a date');
      const position = Number(
        get(db, 'SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM food_entries WHERE date = ?', entry.date).next
      );
      const row = {
        meal: '', slot: 'main', main_food: '', main_qty: 1, kolambu: '', kolambu_qty: 1,
        side1: '', side1_qty: 1, side2: '', side2_qty: 1, time: '', calories: 0, protein: 0,
        ...entry,
        id: entry.id || foodEntryId(entry.date, position),
        sort_order: entry.sort_order ?? position,
        created_at: entry.created_at || now(),
        updated_at: now()
      };
      upsert(db, 'food_entries', row);
      return plain(row);
    },

    deleteFoodEntry(id) {
      run(db, 'DELETE FROM food_entries WHERE id = ?', id);
    },

    foodTotals(iso) {
      return sumFoodEntries(repo.foodEntries(iso));
    },

    /* ── nutrition ─────────────────────────────────────────── */

    nutrition(iso) {
      return plain(get(db, 'SELECT * FROM nutrition_days WHERE date = ?', iso));
    },

    /** Recompute one day's totals from the food log + stored burn. */
    recomputeNutrition(iso, { workoutBurn = 0, watchBurn = 0, target } = {}) {
      const existing = repo.nutrition(iso) || {};
      const totals = repo.foodTotals(iso);
      const day = nutritionDay({
        target: target ?? existing.target ?? repo.settingNumber('nutrition.target_calories', 2300),
        foodCalories: totals.calories,
        workoutBurn: workoutBurn ?? existing.workout_burn ?? 0,
        watchBurn: watchBurn ?? existing.watch_burn ?? 0
      });
      repo.saveNutrition(iso, day);
      return repo.nutrition(iso);
    },

    saveNutrition(iso, day) {
      upsert(db, 'nutrition_days', {
        date: iso,
        target: day.target ?? 2300,
        food_consumed: day.foodConsumed ?? day.food_consumed ?? 0,
        food_deficit: day.foodDeficit ?? day.food_deficit ?? 0,
        workout_burn: day.workoutBurn ?? day.workout_burn ?? 0,
        watch_burn: day.watchBurn ?? day.watch_burn ?? 0,
        total_deficit: day.totalDeficit ?? day.total_deficit ?? 0,
        status: day.status ?? '',
        updated_at: now()
      });
    },

    /* ── work plan ─────────────────────────────────────────── */

    workDay(iso) {
      return plain(get(db, 'SELECT * FROM work_days WHERE date = ?', iso));
    },

    workDays() {
      return all(db, 'SELECT * FROM work_days ORDER BY date').map(plain);
    },

    saveWorkDay(iso, values = {}) {
      const existing = repo.workDay(iso) || {};
      const row = {
        id: workDayId(iso),
        date: iso,
        day_name: '',
        planned_report: '', planned_occurrence: '',
        actual_report: '', actual_occurrence: '',
        additional_report: '', notes: '', skipped: 0,
        ...existing,
        ...values,
        created_at: existing.created_at || now(),
        updated_at: now()
      };
      upsert(db, 'work_days', row);
      return repo.workDay(iso);
    },

    /* ── countdowns + aims ─────────────────────────────────── */

    countdowns() {
      return all(db, 'SELECT * FROM countdowns ORDER BY deadline, title').map(plain);
    },

    saveCountdown(countdown) {
      const input = countdown || {};
      const existing = input.id
        ? plain(get(db, 'SELECT * FROM countdowns WHERE id = ?', input.id)) || {}
        : {};
      const row = {
        id: input.id || makeId('cd', now()),
        emoji: '', title: '', deadline: '', notes: '', status: '',
        ...existing,
        ...input,
        created_at: existing.created_at || now(),
        updated_at: now()
      };
      upsert(db, 'countdowns', row);
      return plain(row);
    },

    deleteCountdown(id) {
      run(db, 'DELETE FROM countdowns WHERE id = ?', id);
    },

    setCountdownStatus(id, status) {
      run(
        db,
        'UPDATE countdowns SET status = ?, updated_at = ? WHERE id = ?',
        String(status || ''),
        now(),
        id
      );
    },

    aims() {
      return all(
        db,
        `SELECT a.*, c.title AS countdown_title, c.deadline AS countdown_deadline
           FROM aims a
           LEFT JOIN countdowns c ON c.id = a.countdown_id
          ORDER BY a.title`
      ).map(plain);
    },

    aim(aimId) {
      return plain(get(db, 'SELECT * FROM aims WHERE id = ?', aimId));
    },

    saveAim(aim) {
      const input = aim || {};
      const existing = input.id ? repo.aim(input.id) || {} : {};
      const row = {
        id: input.id || makeId('aim', now()),
        emoji: '', title: '', notes: '', start_date: '', countdown_id: null,
        ...existing,
        ...input,
        created_at: existing.created_at || now(),
        updated_at: now()
      };
      upsert(db, 'aims', row);
      return plain(row);
    },

    deleteAim(id) {
      run(db, 'DELETE FROM aims WHERE id = ?', id);
    },

    aimEntries(aimId) {
      return all(
        db,
        'SELECT * FROM aim_entries WHERE aim_id = ? ORDER BY date, created_at',
        aimId
      ).map(plain);
    },

    addAimEntry(entry) {
      if (!entry || !entry.aim_id) throw new Error('addAimEntry needs aim_id');
      const row = {
        id: entry.id || makeId('ae', entry.aim_id, entry.date || now()),
        date: entry.date || '',
        type: entry.type || 'step',
        text: entry.text || '',
        ...entry,
        created_at: entry.created_at || now(),
        updated_at: now()
      };
      upsert(db, 'aim_entries', row);
      return plain(row);
    },

    deleteAimEntry(id) {
      run(db, 'DELETE FROM aim_entries WHERE id = ?', id);
    },

    /* ── calendar ──────────────────────────────────────────── */

    calendarItems({ from = '', to = '', type = '' } = {}) {
      const where = [];
      const params = [];
      if (from) { where.push('date >= ?'); params.push(from); }
      if (to) { where.push('date <= ?'); params.push(to); }
      if (type) { where.push('type = ?'); params.push(type); }
      const sql = `SELECT * FROM calendar_items${where.length ? ` WHERE ${where.join(' AND ')}` : ''} ORDER BY date, time`;
      return all(db, sql, ...params).map(plain);
    },

    saveCalendarItem(item) {
      const input = item || {};
      const id = input.id || makeId('cal', now());
      const existing = plain(get(db, 'SELECT * FROM calendar_items WHERE id = ?', id)) || {};
      const row = {
        id,
        type: 'reminder', date: '', time: '', month: null, day: null, title: '',
        notes: '', remind_min: 15, status: '', last_year: 0, event_id: '',
        ...existing,
        ...input,
        id,
        updated_at: now()
      };
      upsert(db, 'calendar_items', row);
      return plain(row);
    },

    deleteCalendarItem(id) {
      run(db, 'DELETE FROM calendar_items WHERE id = ?', id);
    },

    /* ── time skips ────────────────────────────────────────── */

    timeSkips(iso) {
      return all(
        db,
        'SELECT * FROM time_skips WHERE date = ? ORDER BY from_time, id',
        iso
      ).map(plain);
    },

    addTimeSkip(skip) {
      if (!skip || !skip.date) throw new Error('addTimeSkip needs a date');
      const row = {
        id: skip.id || makeId('ts', skip.date, skip.from_time || '', skip.to_time || ''),
        from_time: '', to_time: '', title: '', notes: '',
        ...skip,
        created_at: skip.created_at || now()
      };
      upsert(db, 'time_skips', row);
      return plain(row);
    },

    deleteTimeSkip(id) {
      run(db, 'DELETE FROM time_skips WHERE id = ?', id);
    },

    /* ── streak ───────────────────────────────────────────── */

    streakOverrides() {
      const out = {};
      for (const row of all(db, 'SELECT date, manual FROM streak_overrides ORDER BY date')) {
        out[row.date] = row.manual;
      }
      return out;
    },

    setStreakOverride(iso, manual) {
      const value = String(manual || '').toUpperCase();
      if (!value) {
        run(db, 'DELETE FROM streak_overrides WHERE date = ?', iso);
        return;
      }
      upsert(db, 'streak_overrides', { date: iso, manual: value, at: now() });
    },

    /** 30-day window ending on `endDate` (defaults to today). */
    streak(endDate = toISO(todayCivil())) {
      const statsByDate = {};
      for (const row of all(
        db,
        `SELECT date,
                SUM(CASE WHEN status = 'YES' THEN 1 ELSE 0 END) AS yes,
                SUM(CASE WHEN status IN ('YES','NO','PARTIAL') THEN 1 ELSE 0 END) AS total
           FROM tracker_entries GROUP BY date`
      )) {
        statsByDate[row.date] = {
          yes: Number(row.yes),
          total: Number(row.total),
          pct: Number(row.total) > 0 ? Math.round((Number(row.yes) / Number(row.total)) * 100) : 0
        };
      }
      return buildStreakWindow({
        endDate: parseISO(endDate),
        overrides: repo.streakOverrides(),
        statsByDate
      });
    },

    /* ── aggregates ───────────────────────────────────────── */

    /** Per-day completion between two ISO dates (inclusive). */
    completionDays(from, to) {
      return all(
        db,
        `SELECT date,
                SUM(CASE WHEN status = 'YES' THEN 1 ELSE 0 END) AS yes,
                SUM(CASE WHEN status IN ('YES','NO','PARTIAL') THEN 1 ELSE 0 END) AS total
           FROM tracker_entries
          WHERE date >= ? AND date <= ?
          GROUP BY date
          ORDER BY date`,
        from,
        to
      )
        .map(plain)
        .map((row) => ({
          date: row.date,
          yes: Number(row.yes) || 0,
          total: Number(row.total) || 0,
          pct: Number(row.total) > 0 ? Math.round((Number(row.yes) / Number(row.total)) * 100) : 0
        }));
    },

    /** Cumulative numbers for the Dashboard (all history, not one day). */
    history() {
      const tracker = plain(get(
        db,
        `SELECT COUNT(DISTINCT date) AS days,
                COUNT(*) AS entries,
                COALESCE(SUM(CASE WHEN status = 'YES' THEN 1 ELSE 0 END), 0) AS yes,
                COALESCE(SUM(CASE WHEN status = 'NO' THEN 1 ELSE 0 END), 0) AS no,
                COALESCE(SUM(CASE WHEN status = 'PARTIAL' THEN 1 ELSE 0 END), 0) AS partial,
                MIN(date) AS first_date,
                MAX(date) AS last_date
           FROM tracker_entries`
      )) || {};

      const recent = all(
        db,
        `SELECT date,
                SUM(CASE WHEN status = 'YES' THEN 1 ELSE 0 END) AS yes,
                SUM(CASE WHEN status IN ('YES','NO','PARTIAL') THEN 1 ELSE 0 END) AS total
           FROM tracker_entries
          GROUP BY date
          ORDER BY date DESC
          LIMIT 14`
      )
        .map(plain)
        .reverse()
        .map((row) => ({
          date: row.date,
          yes: Number(row.yes) || 0,
          total: Number(row.total) || 0,
          pct: Number(row.total) > 0 ? Math.round((Number(row.yes) / Number(row.total)) * 100) : 0
        }));

      const count = (table, where = '') =>
        Number(get(db, `SELECT COUNT(*) AS n FROM ${table}${where}`).n) || 0;

      return {
        days: Number(tracker.days) || 0,
        entries: Number(tracker.entries) || 0,
        yes: Number(tracker.yes) || 0,
        no: Number(tracker.no) || 0,
        partial: Number(tracker.partial) || 0,
        firstDate: tracker.first_date || '',
        lastDate: tracker.last_date || '',
        healthDays: count('health_days'),
        workDays: count('work_days'),
        workReported: count('work_days', " WHERE actual_report <> ''"),
        notesDone: count('note_items', " WHERE status = 'done'"),
        notesTotal: count('note_items'),
        countdownsActive: count('countdowns', " WHERE status <> 'done'"),
        aims: count('aims'),
        recent
      };
    },

    /** Everything the Routine tab needs for one date. */
    day(iso) {
      const entries = repo.entriesForDate(iso);
      return {
        date: iso,
        entries,
        completion: completionFromStatuses(entries),
        abandon: repo.abandon(iso),
        health: repo.health(iso),
        notes: repo.notes(iso),
        notesProgress: repo.notesProgress(iso),
        nutrition: repo.nutrition(iso),
        foodEntries: repo.foodEntries(iso),
        workDay: repo.workDay(iso),
        timeSkips: repo.timeSkips(iso)
      };
    },

    /** The dashboard headline numbers for one date. */
    dashboard(iso) {
      const completion = repo.completion(iso);
      const streak = repo.streak(iso);
      const health = repo.health(iso);
      const nutrition = repo.nutrition(iso);
      const notes = repo.notesProgress(iso);

      return {
        date: iso,
        completion,
        byHead: repo.completionByHead(iso),
        streak: {
          current: streak.current,
          longest: streak.longest,
          total: streak.total,
          today: streak.today
        },
        abandon: repo.abandon(iso),
        health,
        nutrition,
        notes
      };
    },

    /* ── export/backup ────────────────────────────────────── */

    exportBundle(overrides = {}) {
      return buildExportBundle(db, overrides);
    },

    exportJSON(overrides = {}) {
      return buildExportJSON(db, overrides);
    }
  };

  return repo;
}

export { NOTE_CATEGORIES, HEALTH_FIELDS };
