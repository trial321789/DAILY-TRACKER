/**
 * Demo repository (browser preview only).
 * ═══════════════════════════════════════════════════════════════════
 * Implements the read half of the repository interface over the plain
 * tables produced by `importBundle()`, plus in-memory writes so the new
 * UI can be clicked through without a SQLite driver. Nothing is
 * persisted and this module is never used by the product runtime: the
 * real app uses `createRepository()` over SQLite.
 *
 * It exists so the UI can be developed and visually checked against the
 * same fixture the migration tests use.
 */

import { trackerEntryId, noteItemId, foodEntryId, makeId } from '../data/ids.js';
import { completionFromStatuses, completionByHead } from '../domain/tracker.js';
import { buildStreakWindow } from '../domain/streak.js';
import { noteProgress } from '../domain/notes.js';
import { parseISO, toISO, todayCivil } from '../core/datetime.js';

const NOW = '2026-12-10T12:00:00.000Z';

export function createDemoRepository(tables) {
  const now = () => NOW;

  const setting = (key, fallback = '') => {
    const row = (tables.settings || []).find((s) => s.key === key);
    return row ? row.value : fallback;
  };
  const settingNumber = (key, fallback = 0) => {
    const n = Number(setting(key, String(fallback)));
    return Number.isFinite(n) ? n : fallback;
  };

  const tasks = ({ archived = false } = {}) =>
    (tables.tasks || [])
      .filter((t) => (archived ? t.archived : !t.archived))
      .slice()
      .sort((a, b) => a.sort_order - b.sort_order || a.area.localeCompare(b.area));

  const taskById = (id) => (tables.tasks || []).find((t) => t.id === id) || null;

  const entriesForDate = (iso) => {
    const out = [];
    for (const entry of tables.tracker_entries || []) {
      if (entry.date !== iso) continue;
      const task = taskById(entry.task_id);
      out.push({
        ...entry,
        area: task ? task.area : entry.task_id,
        head: task ? task.head : '',
        archived: task ? task.archived : 0,
        sub_category: task ? task.sub_category : '',
        task_planned_time: task ? task.planned_time : '',
        sort_order: task ? task.sort_order : 9999
      });
    }
    return out.sort((a, b) => a.sort_order - b.sort_order || a.area.localeCompare(b.area));
  };

  const completion = (iso) => completionFromStatuses(entriesForDate(iso));

  const healthDefaults = () => ({
    water_target: settingNumber('health.water_target', 27),
    break_target: settingNumber('health.break_target', 9),
    hair_target: settingNumber('health.hair_target', 2),
    face_target: settingNumber('health.face_target', 2),
    teeth_target: settingNumber('health.teeth_target', 2)
  });

  const health = (iso) => {
    const row = (tables.health_days || []).find((h) => h.date === iso);
    if (row) return row;
    return {
      date: iso, water: 0, break_count: 0, hair: 0, face: 0, teeth: 0,
      ...healthDefaults(), cycling_m: 0, cycling_e: 0, skipping: 0,
      steps: 0, saved_at: ''
    };
  };

  const notes = (iso) => {
    const grouped = {};
    for (const category of ['positive', 'improve', 'common', 'learned', 'office']) {
      grouped[category] = (tables.note_items || [])
        .filter((n) => n.date === iso && n.category === category)
        .sort((a, b) => a.position - b.position);
    }
    return grouped;
  };

  const notesProgress = (iso) => {
    const grouped = notes(iso);
    const out = {};
    for (const key of Object.keys(grouped)) out[key] = noteProgress(grouped[key]);
    return out;
  };

  const streakOverrides = () => {
    const out = {};
    for (const row of tables.streak_overrides || []) out[row.date] = row.manual;
    return out;
  };

  const streak = (endDate = toISO(todayCivil())) => {
    const statsByDate = {};
    for (const entry of tables.tracker_entries || []) {
      if (!statsByDate[entry.date]) statsByDate[entry.date] = [];
      statsByDate[entry.date].push(entry.status);
    }
    for (const date of Object.keys(statsByDate)) {
      const stats = completionFromStatuses(statsByDate[date]);
      statsByDate[date] = stats;
    }
    return buildStreakWindow({
      endDate: parseISO(endDate),
      overrides: streakOverrides(),
      statsByDate
    });
  };

  /* ── in-memory writes (demo only) ─────────────────────────── */

  const saveEntry = (iso, taskId, patch = {}) => {
    tables.tracker_entries = tables.tracker_entries || [];
    const index = tables.tracker_entries.findIndex(
      (e) => e.date === iso && e.task_id === taskId
    );
    const existing = index >= 0 ? tables.tracker_entries[index] : {};
    const status = String(patch.status ?? existing.status ?? '').trim().toUpperCase();
    const merged = {
      id: trackerEntryId(taskId, iso),
      task_id: taskId,
      date: iso,
      status,
      planned_time: String(patch.planned_time ?? existing.planned_time ?? ''),
      actual_time: String(patch.actual_time ?? existing.actual_time ?? ''),
      reason: String(patch.reason ?? existing.reason ?? ''),
      created_at: existing.created_at || now(),
      updated_at: now()
    };

    if (!merged.status && !merged.planned_time && !merged.actual_time && !merged.reason) {
      if (index >= 0) tables.tracker_entries.splice(index, 1);
      return null;
    }
    if (index >= 0) tables.tracker_entries[index] = merged;
    else tables.tracker_entries.push(merged);
    return merged;
  };

  const abandon = (iso) => (tables.day_abandons || []).find((a) => a.date === iso) || null;

  const abandonDay = (iso, reason) => {
    tables.day_abandons = tables.day_abandons || [];
    if (abandon(iso)) abandon(iso).reason = reason;
    else tables.day_abandons.push({ date: iso, reason, at: now() });
    for (const task of tasks()) saveEntry(iso, task.id, { status: 'NO' });
    return abandon(iso);
  };

  const clearAbandon = (iso) => {
    tables.day_abandons = (tables.day_abandons || []).filter((a) => a.date !== iso);
  };

  const saveHealth = (iso, values = {}) => {
    tables.health_days = tables.health_days || [];
    const index = tables.health_days.findIndex((h) => h.date === iso);
    const merged = { ...health(iso), ...values, saved_at: now() };
    if (index >= 0) tables.health_days[index] = merged;
    else tables.health_days.push(merged);
    return merged;
  };

  const saveNotes = (iso, category, items = []) => {
    tables.note_items = tables.note_items || [];
    tables.note_items = tables.note_items.filter(
      (n) => !(n.date === iso && n.category === category)
    );
    items
      .filter((item) => String(item.text || '').trim() !== '')
      .forEach((item, position) => {
        tables.note_items.push({
          id: noteItemId(iso, category, position),
          date: iso,
          category,
          position,
          text: String(item.text).trim(),
          status: ['done', 'pending', 'ignored', ''].includes(item.status) ? item.status : '',
          created_at: now(),
          updated_at: now()
        });
      });
    return notes(iso)[category];
  };

  const addFoodEntry = (entry) => {
    tables.food_entries = tables.food_entries || [];
    const position = tables.food_entries.filter((e) => e.date === entry.date).length;
    const row = {
      meal: '', slot: 'main', main_food: '', main_qty: 1, kolambu: '', kolambu_qty: 1,
      side1: '', side1_qty: 1, side2: '', side2_qty: 1, time: '', calories: 0, protein: 0,
      ...entry,
      id: entry.id || foodEntryId(entry.date, position),
      sort_order: position,
      created_at: now(),
      updated_at: now()
    };
    tables.food_entries.push(row);
    return row;
  };

  const deleteFoodEntry = (id) => {
    tables.food_entries = (tables.food_entries || []).filter((entry) => entry.id !== id);
  };

  const saveCountdown = (input = {}) => {
    tables.countdowns = tables.countdowns || [];
    const index = input.id
      ? tables.countdowns.findIndex((countdown) => countdown.id === input.id)
      : -1;
    const existing = index >= 0 ? tables.countdowns[index] : {};
    const row = {
      id: input.id || makeId('cd', tables.countdowns.length + 1),
      emoji: '', title: '', deadline: '', notes: '', status: '',
      created_at: now(), updated_at: now(),
      ...existing,
      ...input
    };
    if (index >= 0) tables.countdowns[index] = row;
    else tables.countdowns.push(row);
    return row;
  };

  const deleteCountdown = (id) => {
    tables.countdowns = (tables.countdowns || []).filter((countdown) => countdown.id !== id);
  };

  const setCountdownStatus = (id, status) => {
    const countdown = (tables.countdowns || []).find((item) => item.id === id);
    if (countdown) countdown.status = status;
  };

  const saveCalendarItem = (item) => {
    tables.calendar_items = tables.calendar_items || [];
    const index = tables.calendar_items.findIndex((entry) => entry.id === item.id);
    const row = {
      id: item.id || makeId('cal', tables.calendar_items.length + 1),
      type: 'reminder', date: '', time: '', month: null, day: null,
      title: '', notes: '', remind_min: 15, status: '', last_year: 0,
      event_id: '',
      ...(index >= 0 ? tables.calendar_items[index] : {}),
      ...item
    };
    if (index >= 0) tables.calendar_items[index] = row;
    else tables.calendar_items.push(row);
    return row;
  };

  const deleteCalendarItem = (id) => {
    tables.calendar_items = (tables.calendar_items || []).filter((item) => item.id !== id);
  };

  const saveAim = (input = {}) => {
    tables.aims = tables.aims || [];
    const index = input.id ? tables.aims.findIndex((aim) => aim.id === input.id) : -1;
    const existing = index >= 0 ? tables.aims[index] : {};
    const row = {
      id: input.id || makeId('aim', tables.aims.length + 1),
      emoji: '🎯', title: '', notes: '', start_date: '', countdown_id: null,
      created_at: now(), updated_at: now(),
      ...existing,
      ...input
    };
    if (index >= 0) tables.aims[index] = row;
    else tables.aims.push(row);
    return row;
  };

  const deleteAim = (id) => {
    tables.aims = (tables.aims || []).filter((aim) => aim.id !== id);
    tables.aim_entries = (tables.aim_entries || []).filter((entry) => entry.aim_id !== id);
  };

  const addAimEntry = (entry) => {
    tables.aim_entries = tables.aim_entries || [];
    const row = {
      id: entry.id || makeId('ae', entry.aim_id, tables.aim_entries.length + 1),
      date: '', type: 'step', text: '',
      ...entry,
      created_at: now(),
      updated_at: now()
    };
    tables.aim_entries.push(row);
    return row;
  };

  const deleteAimEntry = (id) => {
    tables.aim_entries = (tables.aim_entries || []).filter((entry) => entry.id !== id);
  };

  return {
    // reads
    tasks,
    task: taskById,
    entriesForDate,
    completion,
    completionByHead: (iso) => completionByHead(
      entriesForDate(iso),
      new Map((tables.tasks || []).map((t) => [t.id, t]))
    ),
    abandon,
    health,
    notes,
    notesProgress,
    streak,
    streakOverrides,
    foodEntries: (iso) => (tables.food_entries || []).filter((f) => f.date === iso),
    nutrition: (iso) => (tables.nutrition_days || []).find((n) => n.date === iso) || null,
    workDay: (iso) => (tables.work_days || []).find((w) => w.date === iso) || null,
    workDays: () => (tables.work_days || []).slice().sort((a, b) => a.date.localeCompare(b.date)),
    foods: () => (tables.foods || []).slice().sort((a, b) => a.name.localeCompare(b.name)),
    timeSkips: (iso) => (tables.time_skips || []).filter((t) => t.date === iso),
    calendarItems: () => (tables.calendar_items || []).slice(),
    countdowns: () => (tables.countdowns || []).slice(),
    aims: () =>
      (tables.aims || []).map((aim) => {
        const countdown = (tables.countdowns || []).find((c) => c.id === aim.countdown_id);
        return {
          ...aim,
          countdown_title: countdown ? countdown.title : null,
          countdown_deadline: countdown ? countdown.deadline : null
        };
      }),
    aimEntries: (aimId) =>
      (tables.aim_entries || [])
        .filter((entry) => entry.aim_id === aimId)
        .sort((a, b) => String(a.date).localeCompare(String(b.date))),
    setting,
    // writes (in-memory)
    saveEntry,
    abandonDay,
    clearAbandon,
    saveHealth,
    saveNotes,
    addFoodEntry,
    deleteFoodEntry,
    saveCountdown,
    deleteCountdown,
    setCountdownStatus,
    saveCalendarItem,
    deleteCalendarItem,
    saveAim,
    deleteAim,
    addAimEntry,
    deleteAimEntry
  };
}
