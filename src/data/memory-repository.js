/**
 * In-memory repository.
 * ═══════════════════════════════════════════════════════════════════
 * Implements the read/write interface the UI uses over plain table
 * arrays. It has two roles:
 *
 *   - Demo adapter: fixture tables, no persistence (web preview).
 *   - Runtime cache: tables hydrated from SQLite at boot on Capacitor.
 *     Every write calls `onChange(table)`, and the SQLite persistence
 *     layer flushes the affected tables in the background.
 *
 * It never replaces the SQLite repository as the source of truth: the
 * database is loaded once, then writes are written back through.
 */

import { trackerEntryId, noteItemId, foodEntryId, workDayId, makeId } from './ids.js';
import { completionFromStatuses, completionByHead } from '../domain/tracker.js';
import { buildStreakWindow } from '../domain/streak.js';
import { noteProgress } from '../domain/notes.js';
import { parseISO, toISO, todayCivil } from '../core/datetime.js';

export function createMemoryRepository(tables, options = {}) {
  const clock = options.clock || (() => new Date().toISOString());
  const onChange = typeof options.onChange === 'function' ? options.onChange : () => {};
  const now = () => clock();

  /** Notify the persistence layer after a table changed. */
  const touch = (table) => onChange(table);

  const setting = (key, fallback = '') => {
    const row = (tables.settings || []).find((s) => s.key === key);
    return row ? row.value : fallback;
  };
  const settingNumber = (key, fallback = 0) => {
    const n = Number(setting(key, String(fallback)));
    return Number.isFinite(n) ? n : fallback;
  };

  const setSetting = (key, value) => {
    tables.settings = tables.settings || [];
    const index = tables.settings.findIndex((row) => row.key === key);
    const row = { key, value: String(value ?? ''), updated_at: now() };
    if (index >= 0) tables.settings[index] = row;
    else tables.settings.push(row);
    touch('settings');
    return row;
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

  const completionDays = (from, to) => {
    const byDate = new Map();
    for (const entry of tables.tracker_entries || []) {
      if (!entry.date || entry.date < from || entry.date > to) continue;
      const status = String(entry.status || '').toUpperCase();
      if (!['YES', 'NO', 'PARTIAL'].includes(status)) continue;
      const day = byDate.get(entry.date) || { date: entry.date, yes: 0, total: 0 };
      if (status === 'YES') day.yes++;
      day.total++;
      byDate.set(entry.date, day);
    }
    return [...byDate.values()]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((day) => ({ ...day, pct: day.total ? Math.round((day.yes / day.total) * 100) : 0 }));
  };

  const history = () => {
    const byDate = new Map();
    let yes = 0;
    let no = 0;
    let partial = 0;

    for (const entry of tables.tracker_entries || []) {
      const status = String(entry.status || '').toUpperCase();
      if (!['YES', 'NO', 'PARTIAL'].includes(status)) continue;
      if (status === 'YES') yes++;
      else if (status === 'NO') no++;
      else partial++;

      const day = byDate.get(entry.date) || { date: entry.date, yes: 0, total: 0 };
      if (status === 'YES') day.yes++;
      day.total++;
      byDate.set(entry.date, day);
    }

    const dates = [...byDate.keys()].sort();
    const recent = [...byDate.values()]
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-14)
      .map((day) => ({
        ...day,
        pct: day.total ? Math.round((day.yes / day.total) * 100) : 0
      }));

    const notes = tables.note_items || [];
    const work = tables.work_days || [];

    return {
      days: dates.length,
      entries: yes + no + partial,
      yes,
      no,
      partial,
      firstDate: dates[0] || '',
      lastDate: dates[dates.length - 1] || '',
      healthDays: (tables.health_days || []).length,
      workDays: work.length,
      workReported: work.filter((day) => day.actual_report).length,
      notesDone: notes.filter((note) => note.status === 'done').length,
      notesTotal: notes.length,
      countdownsActive: (tables.countdowns || []).filter((item) => item.status !== 'done').length,
      aims: (tables.aims || []).length,
      recent
    };
  };

  /* ── in-memory writes ─────────────────────────────────────── */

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
      if (index >= 0) {
        tables.tracker_entries.splice(index, 1);
        touch('tracker_entries');
      }
      return null;
    }
    if (index >= 0) tables.tracker_entries[index] = merged;
    else tables.tracker_entries.push(merged);
    touch('tracker_entries');
    return merged;
  };

  const abandon = (iso) => (tables.day_abandons || []).find((a) => a.date === iso) || null;

  const abandonDay = (iso, reason) => {
    tables.day_abandons = tables.day_abandons || [];
    if (abandon(iso)) abandon(iso).reason = reason;
    else tables.day_abandons.push({ date: iso, reason, at: now() });
    touch('day_abandons');
    for (const task of tasks()) saveEntry(iso, task.id, { status: 'NO' });
    return abandon(iso);
  };

  const clearAbandon = (iso) => {
    tables.day_abandons = (tables.day_abandons || []).filter((a) => a.date !== iso);
    touch('day_abandons');
  };

  const saveHealth = (iso, values = {}) => {
    tables.health_days = tables.health_days || [];
    const index = tables.health_days.findIndex((h) => h.date === iso);
    const merged = { ...health(iso), ...values, saved_at: now() };
    if (index >= 0) tables.health_days[index] = merged;
    else tables.health_days.push(merged);
    touch('health_days');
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
    touch('note_items');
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
    touch('food_entries');
    return row;
  };

  const deleteFoodEntry = (id) => {
    tables.food_entries = (tables.food_entries || []).filter((entry) => entry.id !== id);
    touch('food_entries');
  };

  const saveFood = (food = {}) => {
    tables.foods = tables.foods || [];
    const name = String(food.name || '').trim();
    if (!name) throw new Error('Food name is required');

    const index = tables.foods.findIndex((row) => row.name === name);
    const row = {
      meal_types: '', category: '', sub_category: '',
      calories: 0, protein: 0, default_qty: 1, is_default: 0,
      ...(index >= 0 ? tables.foods[index] : {}),
      ...food,
      name,
      updated_at: now()
    };

    if (index >= 0) tables.foods[index] = row;
    else tables.foods.push(row);
    touch('foods');
    return row;
  };

  const deleteFood = (name) => {
    tables.foods = (tables.foods || []).filter((row) => row.name !== name);
    touch('foods');
  };

  const saveTask = (task = {}) => {
    if (!task.id) throw new Error('saveTask needs an id');
    tables.tasks = tables.tasks || [];
    const index = tables.tasks.findIndex((row) => row.id === task.id);
    const existing = index >= 0 ? tables.tasks[index] : {};
    const row = {
      area: '', head: '', sub_category: '', planned_time: '', alternate_days: '',
      reference: '', burn_calories: 0, archived: 0, sort_order: tables.tasks.length,
      created_at: now(), updated_at: now(),
      ...existing,
      ...task
    };
    if (index >= 0) tables.tasks[index] = row;
    else tables.tasks.push(row);
    touch('tasks');
    return row;
  };

  const deleteTask = (id) => {
    tables.tasks = (tables.tasks || []).filter((task) => task.id !== id);
    tables.tracker_entries = (tables.tracker_entries || []).filter((entry) => entry.task_id !== id);
    touch('tasks');
    touch('tracker_entries');
  };

  const saveWorkDay = (iso, values = {}) => {
    tables.work_days = tables.work_days || [];
    const index = tables.work_days.findIndex((row) => row.date === iso);
    const existing = index >= 0 ? tables.work_days[index] : {};
    const row = {
      id: workDayId(iso), date: iso, day_name: '',
      planned_report: '', planned_occurrence: '',
      actual_report: '', actual_occurrence: '',
      additional_report: '', notes: '', skipped: 0,
      created_at: now(),
      ...existing,
      ...values,
      date: iso,
      updated_at: now()
    };
    if (index >= 0) tables.work_days[index] = row;
    else tables.work_days.push(row);
    touch('work_days');
    return row;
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
    touch('countdowns');
    return row;
  };

  const deleteCountdown = (id) => {
    tables.countdowns = (tables.countdowns || []).filter((countdown) => countdown.id !== id);
    touch('countdowns');
  };

  const setCountdownStatus = (id, status) => {
    const countdown = (tables.countdowns || []).find((item) => item.id === id);
    if (countdown) {
      countdown.status = status;
      touch('countdowns');
    }
  };

  const saveCalendarItem = (item) => {
    tables.calendar_items = tables.calendar_items || [];
    const index = tables.calendar_items.findIndex((entry) => entry.id === item.id);
    const row = {
      id: item.id || makeId('cal', tables.calendar_items.length + 1),
      type: 'reminder', date: '', time: '', month: null, day: null,
      title: '', notes: '', remind_min: 15, status: '', last_year: 0,
      event_id: '', updated_at: now(),
      ...(index >= 0 ? tables.calendar_items[index] : {}),
      ...item,
      updated_at: now()
    };
    if (index >= 0) tables.calendar_items[index] = row;
    else tables.calendar_items.push(row);
    touch('calendar_items');
    return row;
  };

  const deleteCalendarItem = (id) => {
    tables.calendar_items = (tables.calendar_items || []).filter((item) => item.id !== id);
    touch('calendar_items');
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
    touch('aims');
    return row;
  };

  const deleteAim = (id) => {
    tables.aims = (tables.aims || []).filter((aim) => aim.id !== id);
    tables.aim_entries = (tables.aim_entries || []).filter((entry) => entry.aim_id !== id);
    touch('aim_entries');
    touch('aims');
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
    touch('aim_entries');
    return row;
  };

  const deleteAimEntry = (id) => {
    tables.aim_entries = (tables.aim_entries || []).filter((entry) => entry.id !== id);
    touch('aim_entries');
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
    history,
    completionDays,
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
    setSetting,
    // writes (in-memory)
    saveEntry,
    saveTask,
    deleteTask,
    saveWorkDay,
    abandonDay,
    clearAbandon,
    saveHealth,
    saveNotes,
    addFoodEntry,
    deleteFoodEntry,
    saveFood,
    deleteFood,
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
