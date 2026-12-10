/**
 * Repository adapter over the existing Apps Script backend.
 * ═══════════════════════════════════════════════════════════════════
 * Implements the same read interface as the SQLite repository, so the
 * new UI runs unchanged against the author's real data during the
 * transition. Reads are synchronous from a cache filled by
 * `refresh(date)` / `refreshAux()`; writes are async and go straight to
 * the legacy API.
 *
 * Legacy ids are preserved where they exist (calendar, countdown, aim,
 * aim entry). Routine entries are keyed by the legacy task id, which is
 * already `slugifyArea(area)` in Code.js.
 */

import { isoDate, clock, text, upper, num } from '../data/values.js';
import { slugifyArea, trackerEntryId, noteItemId, foodEntryId, workDayId, makeId } from '../data/ids.js';
import { isoToDMY, parseClock, formatDotTime } from '../core/datetime.js';
import { completionFromStatuses, completionByHead } from '../domain/tracker.js';
import { nutritionDay, sumFoodEntries } from '../domain/nutrition.js';
import { watchBurn } from '../domain/burn.js';
import { noteProgress } from '../domain/notes.js';

const NOTE_CATEGORIES = ['positive', 'improve', 'common', 'learned', 'office'];

const DEFAULT_TARGETS = Object.freeze({
  'health.water_target': '27',
  'health.break_target': '9',
  'health.hair_target': '2',
  'health.face_target': '2',
  'health.teeth_target': '2',
  'nutrition.target_calories': '2300'
});

function plainDate(value) {
  return isoDate(value);
}

export function createLegacyRepository(api, options = {}) {
  const now = options.now || (() => new Date().toISOString());

  let date = '';
  let payload = null;
  let streakData = null;
  let countdownRows = [];
  let aimRows = { aims: [], entries: {} };
  let skipRows = [];
  let workRows = [];

  /* ── mapping ──────────────────────────────────────────────── */

  const tasks = () =>
    (payload && payload.tasks ? payload.tasks : []).map((task, index) => ({
      id: text(task.id) || slugifyArea(task.area),
      area: text(task.area),
      head: text(task.head),
      sub_category: text(task.subCategory),
      planned_time: text(task.plannedTime),
      alternate_days: '',
      reference: text(task.reference),
      burn_calories: num(task.burnCalories, 0),
      archived: 0,
      sort_order: index,
      created_at: '',
      updated_at: ''
    }));

  const taskById = (id) => tasks().find((task) => task.id === id) || null;
  const taskByArea = (area) =>
    tasks().find((task) => task.area.toLowerCase() === String(area || '').toLowerCase()) || null;

  const entriesForDate = (iso) => {
    if (!payload || iso !== date) return [];
    const catalogue = tasks();
    const byArea = new Map(catalogue.map((task) => [task.area.toLowerCase(), task]));

    return (payload.submissions || [])
      .map((submission, index) => {
        const task = byArea.get(String(submission.area || '').toLowerCase()) || {
          id: slugifyArea(submission.area),
          area: text(submission.area),
          head: '',
          sub_category: '',
          planned_time: '',
          archived: 0,
          sort_order: catalogue.length + index
        };
        return {
          id: trackerEntryId(task.id, iso),
          task_id: task.id,
          date: iso,
          status: upper(submission.status),
          planned_time: text(submission.plannedTime),
          actual_time: text(submission.actualTime),
          reason: text(submission.reason),
          created_at: '',
          updated_at: '',
          area: task.area,
          head: task.head,
          sub_category: task.sub_category,
          archived: task.archived || 0,
          sort_order: task.sort_order,
          task_planned_time: task.planned_time
        };
      })
      .sort((a, b) => a.sort_order - b.sort_order || a.area.localeCompare(b.area));
  };

  const completion = (iso) => completionFromStatuses(entriesForDate(iso));

  const completionByHeadForDate = (iso) =>
    completionByHead(entriesForDate(iso), new Map(tasks().map((t) => [t.id, t])));

  const abandon = (iso) => {
    if (!payload || iso !== date || !payload.abandoned) return null;
    return { date: iso, reason: text(payload.abandonReason), at: '' };
  };

  const health = (iso) => {
    const source = (payload && iso === date && payload.healthHabits) || {};
    const habit = (key, fallbackTarget) => {
      const value = source[key];
      if (value && typeof value === 'object') {
        return { count: num(value.count, 0), target: num(value.target, fallbackTarget) };
      }
      return { count: num(value, 0), target: fallbackTarget };
    };
    const watch = source.watch || {};

    const water = habit('water', 27);
    const brk = habit('break', 9);
    const hair = habit('hair', 2);
    const face = habit('face', 2);
    const teeth = habit('teeth', 2);

    return {
      date: iso,
      water: water.count,
      break_count: brk.count,
      hair: hair.count,
      face: face.count,
      teeth: teeth.count,
      water_target: water.target,
      break_target: brk.target,
      hair_target: hair.target,
      face_target: face.target,
      teeth_target: teeth.target,
      cycling_m: num(watch.cyclingM, 0),
      cycling_e: num(watch.cyclingE, 0),
      skipping: num(watch.skipping, 0),
      steps: num(watch.steps, 0),
      saved_at: text(source.savedAt)
    };
  };

  const notes = (iso) => {
    const source = (payload && iso === date && payload.notes) || {};
    const out = {};
    for (const category of NOTE_CATEGORIES) {
      out[category] = (source[category] || []).map((item, position) => ({
        id: text(item && item.id) || noteItemId(iso, category, position),
        date: iso,
        category,
        position,
        text: String((item && item.text) ?? item ?? '').trim(),
        status: text(item && item.status),
        created_at: '',
        updated_at: ''
      }));
    }
    return out;
  };

  const notesProgress = (iso) => {
    const grouped = notes(iso);
    const out = {};
    for (const category of Object.keys(grouped)) out[category] = noteProgress(grouped[category]);
    return out;
  };

  const streak = () => {
    const source = streakData || {};
    return {
      days: Array.isArray(source.days) ? source.days : [],
      current: num(source.current, 0),
      longest: num(source.longest, 0),
      total: num(source.total, 0),
      today: Boolean(source.today)
    };
  };

  const streakOverrides = () => ({});

  const foodEntries = (iso) => {
    if (!payload || iso !== date) return [];
    return (payload.foodLog || []).map((item, index) => ({
      id: foodEntryId(iso, index),
      date: iso,
      meal: text(item.meal),
      slot: text(item.slot) || 'main',
      main_food: text(item.mainFood),
      main_qty: num(item.mainQty, 1),
      kolambu: text(item.kolambu),
      kolambu_qty: num(item.kolambuQty, 1),
      side1: text(item.side1),
      side1_qty: num(item.side1Qty, 1),
      side2: text(item.side2),
      side2_qty: num(item.side2Qty, 1),
      time: clock(item.time),
      calories: num(item.calories, 0),
      protein: num(item.protein, 0),
      sort_order: index,
      created_at: '',
      updated_at: ''
    }));
  };

  const foods = () =>
    Object.entries((payload && payload.foodDb) || {})
      .map(([name, food]) => ({
        name,
        meal_types: text(food.mealType),
        category: text(food.category),
        sub_category: text(food.subCategory),
        calories: num(food.calories, 0),
        protein: num(food.protein, 0),
        default_qty: num(food.defaultQty, 1),
        is_default: food.isDefault ? 1 : 0,
        updated_at: ''
      }))
      .sort((a, b) => a.name.localeCompare(b.name));

  const nutrition = (iso) => {
    if (!payload || iso !== date) return null;
    const totals = sumFoodEntries(foodEntries(iso));
    const day = nutritionDay({
      target: 2300,
      foodCalories: totals.calories,
      workoutBurn: num(payload.workoutBurn, 0),
      watchBurn: watchBurn(health(iso).steps)
    });
    return {
      date: iso,
      target: day.target,
      food_consumed: day.foodConsumed,
      food_deficit: day.foodDeficit,
      workout_burn: day.workoutBurn,
      watch_burn: day.watchBurn,
      total_deficit: day.totalDeficit,
      status: day.status,
      updated_at: ''
    };
  };

  const workDay = (iso) => workRows.find((row) => row.date === iso) || null;
  const workDays = () => workRows.slice();

  const countdowns = () =>
    countdownRows.map((item) => ({
      id: text(item.id),
      emoji: text(item.emoji),
      title: text(item.title),
      deadline: plainDate(item.deadline),
      notes: text(item.notes),
      status: text(item.status),
      created_at: text(item.createdAt),
      updated_at: text(item.updatedAt)
    }));

  const aims = () => {
    const byTitle = new Map(countdowns().map((c) => [c.title.trim(), c]));
    return (aimRows.aims || []).map((aim) => {
      const match = byTitle.get(String(aim.title || '').trim());
      return {
        id: text(aim.id),
        emoji: text(aim.emoji) || '🎯',
        title: text(aim.title),
        notes: text(aim.notes),
        start_date: plainDate(aim.startDate),
        countdown_id: match ? match.id : null,
        countdown_title: match ? match.title : null,
        countdown_deadline: plainDate(aim.deadline) || (match ? match.deadline : ''),
        created_at: '',
        updated_at: ''
      };
    });
  };

  const aimEntries = (aimId) =>
    ((aimRows.entries && aimRows.entries[aimId]) || []).map((entry) => ({
      id: text(entry.id),
      aim_id: text(entry.aimId) || aimId,
      date: plainDate(entry.date),
      type: text(entry.type) || 'step',
      text: text(entry.text),
      created_at: '',
      updated_at: ''
    }));

  const calendarItems = () =>
    ((payload && payload.calendarItems) || []).map((item) => ({
      id: text(item.id),
      type: text(item.type) || 'reminder',
      date: plainDate(item.date),
      time: clock(item.time),
      month: num(item.month, 0) || null,
      day: num(item.day, 0) || null,
      title: text(item.title),
      notes: text(item.notes),
      remind_min: num(item.remindMin, 15),
      status: text(item.status),
      last_year: num(item.lastYear, 0),
      event_id: text(item.eventId),
      updated_at: ''
    }));

  const timeSkips = (iso) =>
    skipRows
      .map((item) => ({
        id: text(item.id),
        date: plainDate(item.date),
        from_time: clock(item.from),
        to_time: clock(item.to),
        title: text(item.title),
        notes: text(item.notes),
        created_at: ''
      }))
      .filter((item) => !iso || item.date === iso)
      .sort((a, b) => a.from_time.localeCompare(b.from_time));

  const setting = (key, fallback = '') => {
    const map = { ...DEFAULT_TARGETS, timezone: 'Asia/Kolkata', 'week.mode': 'legacy' };
    return map[key] ?? fallback;
  };

  /* ── loading ─────────────────────────────────────────────── */

  async function refresh(iso) {
    const [load, streakResult] = await Promise.all([
      api.load(iso),
      api.streakLoad(iso)
    ]);
    payload = load;
    streakData = streakResult;
    date = iso;
    return load;
  }

  async function refreshAux() {
    const [countdownResult, aimResult, skipResult] = await Promise.all([
      api.countdownLoad(date),
      api.aimLoad(date),
      api.timeSkipsLoad(date)
    ]);
    countdownRows = (countdownResult && countdownResult.items) || [];
    aimRows = {
      aims: (aimResult && aimResult.aims) || [],
      entries: (aimResult && aimResult.entries) || {}
    };
    skipRows = (skipResult && skipResult.items) || [];
  }

  async function refreshWork(year, month) {
    const result = await api.workPlanLoad(date, year, month);
    workRows = ((result && result.rows) || []).map((row) => {
      const iso = plainDate(row.date);
      return {
        id: workDayId(iso),
        date: iso,
        day_name: text(row.dow),
        planned_report: text(row.planned),
        planned_occurrence: text(row.plannedOccRaw),
        actual_report: text(row.actual),
        actual_occurrence: text(row.actualOccRaw),
        additional_report: text(row.additional),
        notes: text(row.notes),
        skipped: row.skip ? 1 : 0,
        created_at: '',
        updated_at: ''
      };
    });
    return workRows;
  }

  async function reloadCountdowns() {
    const result = await api.countdownLoad(date);
    countdownRows = (result && result.items) || [];
    return countdowns();
  }

  const toLegacyDeadline = (iso) => (iso ? isoToDMY(iso) : '');

  /* ── writes ───────────────────────────────────────────────── */

  const submissionFromEntry = (entry) => ({
    area: entry.area,
    status: entry.status,
    plannedTime: entry.planned_time,
    actualTime: entry.actual_time,
    reason: entry.reason
  });

  async function saveEntry(iso, taskId, patch = {}) {
    let entries = entriesForDate(iso);
    const index = entries.findIndex((entry) => entry.task_id === taskId);
    const base = index >= 0 ? entries[index] : {
      task_id: taskId,
      area: (taskById(taskId) || { area: taskId }).area,
      status: '',
      planned_time: '',
      actual_time: '',
      reason: ''
    };
    const merged = {
      ...base,
      status: upper(patch.status ?? base.status),
      planned_time: patch.planned_time ?? base.planned_time,
      actual_time: patch.actual_time ?? base.actual_time,
      reason: patch.reason ?? base.reason
    };

    const submissions = entries.map(submissionFromEntry);
    if (index >= 0) submissions[index] = submissionFromEntry(merged);
    else submissions.push(submissionFromEntry(merged));

    await api.saveTracker(iso, submissions);
    payload.submissions = submissions;
    return merged;
  }

  async function abandonDay(iso, reason) {
    await api.abandonDay(iso, reason);
    await refresh(iso);
  }

  async function clearAbandon(iso) {
    await api.unabandonDay(iso);
    await refresh(iso);
  }

  async function saveHealth(iso, values = {}) {
    const current = health(iso);
    const next = { ...current, ...values };
    await api.saveHealthHabits(iso, {
      water: next.water,
      break: next.break_count,
      hair: next.hair,
      face: next.face,
      teeth: next.teeth,
      watch: {
        cyclingM: next.cycling_m,
        cyclingE: next.cycling_e,
        skipping: next.skipping,
        steps: next.steps
      }
    });
    if (payload) {
      payload.healthHabits = {
        ...(payload.healthHabits || {}),
        water: { count: next.water, target: next.water_target },
        break: { count: next.break_count, target: next.break_target },
        hair: { count: next.hair, target: next.hair_target },
        face: { count: next.face, target: next.face_target },
        teeth: { count: next.teeth, target: next.teeth_target },
        watch: {
          cyclingM: next.cycling_m,
          cyclingE: next.cycling_e,
          skipping: next.skipping,
          steps: next.steps
        }
      };
    }
    return next;
  }

  async function saveNotes(iso, category, items = []) {
    if (!NOTE_CATEGORIES.includes(category)) throw new Error(`Unknown note category: ${category}`);
    const current = notes(iso);
    const next = {
      ...current,
      [category]: items
        .filter((item) => item && String(item.text || '').trim() !== '')
        .map((item, position) => ({
          id: item.id || noteItemId(iso, category, position),
          text: String(item.text).trim(),
          status: item.status || ''
        }))
    };
    await api.saveNotes(iso, next);
    if (payload) payload.notes = next;
    return next[category];
  }

  const entryToLegacy = (entry) => ({
    meal: entry.meal,
    slot: entry.slot,
    mainFood: entry.main_food,
    mainQty: entry.main_qty,
    kolambu: entry.kolambu,
    kolambuQty: entry.kolambu_qty,
    side1: entry.side1,
    side1Qty: entry.side1_qty,
    side2: entry.side2,
    side2Qty: entry.side2_qty,
    time: entry.time,
    calories: entry.calories,
    protein: entry.protein
  });

  async function addFoodEntry(entry) {
    const iso = entry.date || date;
    const rows = foodEntries(iso);
    const row = {
      id: foodEntryId(iso, rows.length),
      date: iso,
      meal: '', slot: 'main', main_food: '', main_qty: 1,
      kolambu: '', kolambu_qty: 1, side1: '', side1_qty: 1,
      side2: '', side2_qty: 1, time: '', calories: 0, protein: 0,
      sort_order: rows.length,
      created_at: '', updated_at: '',
      ...entry
    };

    const legacy = [...rows, row].map(entryToLegacy);
    await api.saveFood(iso, legacy);
    if (payload) payload.foodLog = legacy;
    return row;
  }

  async function deleteFoodEntry(id) {
    const rows = foodEntries(date).filter((entry) => entry.id !== id);
    const legacy = rows.map(entryToLegacy);
    await api.saveFood(date, legacy);
    if (payload) payload.foodLog = legacy;
  }

  async function saveCountdown(input = {}) {
    await api.countdownSave(date, {
      id: input.id,
      title: input.title || '',
      deadline: toLegacyDeadline(input.deadline),
      notes: input.notes || ''
    });
    return reloadCountdowns();
  }

  async function deleteCountdown(id) {
    await api.countdownDelete(date, id);
    return reloadCountdowns();
  }

  async function setCountdownStatus(id, status) {
    await api.countdownStatus(date, id, status);
    return reloadCountdowns();
  }

  const calendarItemToLegacy = (item) => {
    const time = parseClock(item.time);
    return {
      id: item.id,
      type: item.type,
      date: item.date ? isoToDMY(item.date) : '',
      time: time ? formatDotTime(time) : '',
      month: item.month,
      day: item.day,
      title: item.title,
      notes: item.notes,
      remindMin: item.remind_min,
      status: item.status,
      lastYear: item.last_year,
      eventId: item.event_id
    };
  };

  async function saveCalendarItem(item) {
    const list = calendarItems();
    const index = list.findIndex((entry) => entry.id === item.id);
    const row = {
      id: item.id || makeId('cal', now()),
      type: 'reminder', date: '', time: '', month: null, day: null,
      title: '', notes: '', remind_min: 15, status: '', last_year: 0,
      event_id: '',
      ...(index >= 0 ? list[index] : {}),
      ...item
    };
    if (index >= 0) list[index] = row;
    else list.push(row);

    const legacy = list.map(calendarItemToLegacy);
    await api.saveCalendarItems(date, legacy);
    if (payload) payload.calendarItems = legacy;
    return row;
  }

  async function deleteCalendarItem(id) {
    const legacy = calendarItems()
      .filter((item) => item.id !== id)
      .map(calendarItemToLegacy);
    await api.saveCalendarItems(date, legacy);
    if (payload) payload.calendarItems = legacy;
  }

  async function reloadAims() {
    const [aimResult, countdownResult] = await Promise.all([
      api.aimLoad(date),
      api.countdownLoad(date)
    ]);
    aimRows = {
      aims: (aimResult && aimResult.aims) || [],
      entries: (aimResult && aimResult.entries) || {}
    };
    countdownRows = (countdownResult && countdownResult.items) || [];
    return aims();
  }

  async function saveAim(input = {}) {
    await api.aimSave(date, {
      id: input.id,
      emoji: input.emoji || '🎯',
      title: input.title || '',
      notes: input.notes || '',
      startDate: input.start_date ? isoToDMY(input.start_date) : ''
    });
    return reloadAims();
  }

  async function deleteAim(id) {
    await api.aimDelete(date, id);
    return reloadAims();
  }

  async function addAimEntry(entry) {
    await api.aimEntryAdd(date, {
      aimId: entry.aim_id,
      date: entry.date ? isoToDMY(entry.date) : '',
      type: entry.type || 'step',
      text: entry.text || ''
    });
    return reloadAims();
  }

  async function deleteAimEntry(id) {
    await api.aimEntryDelete(date, id);
    return reloadAims();
  }

  return {
    // meta
    get date() { return date; },
    get mode() { return 'legacy'; },
    refresh,
    refreshAux,
    refreshWork,

    // reads
    tasks,
    task: taskById,
    entriesForDate,
    completion,
    completionByHead: completionByHeadForDate,
    abandon,
    health,
    notes,
    notesProgress,
    streak,
    streakOverrides,
    foodEntries,
    foods,
    nutrition,
    workDay,
    workDays,
    countdowns,
    aims,
    aimEntries,
    calendarItems,
    timeSkips,
    setting,
    calendarItem: (id) => calendarItems().find((item) => item.id === id) || null,

    // writes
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
