/**
 * View models: read data -> everything a view needs, already formatted.
 * ═══════════════════════════════════════════════════════════════════
 * These functions only call the read half of the repository interface
 * (see src/data/repository.js). The memory adapter in
 * src/data/memory-repository.js
 * implements the same reads, so the same view models drive the fixture
 * demo and the real SQLite app.
 *
 * No DOM here: all of this is tested in Node.
 */

import {
  dateLabel, statusGlyph, statusLabel, pct, counter, progressText,
  minutesOfTime, parseTimeRange
} from './format.js';
import { ICONS } from './icons.js';
import { MEALS, mealTotals, slotForFood } from '../domain/food.js';
import { sumFoodEntries, nutritionDay } from '../domain/nutrition.js';
import { isTaskVisible } from '../domain/schedule.js';
import { parseISO, diffDays, dayOfWeek, todayISO, MONTH_NAMES } from '../core/datetime.js';

export const NOTE_LABELS = Object.freeze({
  positive: 'Positive',
  improve: 'Improve',
  common: 'Common',
  learned: 'Learned',
  office: 'Office'
});

export const TAB_META = Object.freeze({
  dashboard: { icon: ICONS.dashboard, label: 'Dashboard' },
  routine: { icon: ICONS.routine, label: 'To Do' },
  health: { icon: ICONS.health, label: 'Health' },
  workout: { icon: ICONS.workout, label: 'Workout' },
  food: { icon: ICONS.food, label: 'Food' },
  notes: { icon: ICONS.notes, label: 'Notes' },
  rem: { icon: ICONS.rem, label: 'Reminders' },
  countdown: { icon: ICONS.countdown, label: 'Countdown' },
  transform: { icon: ICONS.transform, label: 'Aims' },
  work: { icon: ICONS.work, label: 'Work' },
  master: { icon: ICONS.master, label: 'Master' }
});

/** Time-of-day sections shared by To Do and Master. */
export const ROUTINE_SECTIONS = Object.freeze([
  { key: 'early', label: 'EARLY MORNING', from: 0, to: 359 },
  { key: 'morning', label: 'MORNING', from: 360, to: 719 },
  { key: 'afternoon', label: 'AFTERNOON', from: 720, to: 1019 },
  { key: 'evening', label: 'EVENING', from: 1020, to: 1259 },
  { key: 'night', label: 'NIGHT', from: 1260, to: 1439 },
  { key: 'anytime', label: 'ANY TIME', from: null, to: null }
]);

function sectionOf(minutes) {
  if (minutes === null || minutes === undefined) return 'anytime';
  const found = ROUTINE_SECTIONS.find(
    (section) => section.from !== null && minutes >= section.from && minutes <= section.to
  );
  return found ? found.key : 'anytime';
}

/* ── header ─────────────────────────────────────────────────────── */

export function buildHeaderView(repo, iso) {
  const completion = repo.completion(iso);
  const abandon = repo.abandon(iso);
  return {
    date: iso,
    label: dateLabel(iso),
    completion,
    text: progressText(completion),
    pct: completion.pct,
    abandoned: Boolean(abandon),
    abandonReason: abandon ? abandon.reason : ''
  };
}

/* ── routine ───────────────────────────────────────────────────── */

export function buildRoutineView(repo, iso) {
  const entries = repo.entriesForDate(iso);
  const byTask = new Map(entries.map((entry) => [entry.task_id, entry]));
  const rows = [];
  const seen = new Set();

  const row = (task, entry = {}) => {
    const planned = entry.planned_time || task.planned_time || '';
    const minutes = minutesOfTime(planned);
    return {
      id: task.id,
      area: task.area || entry.area || task.id,
      category: task.head || entry.head || 'OTHER',
      burn: Number(task.burn_calories) || 0,
      status: entry.status || '',
      glyph: statusGlyph(entry.status),
      statusLabel: statusLabel(entry.status),
      planned,
      actual: entry.actual_time || '',
      reason: entry.reason || '',
      minutes,
      section: sectionOf(minutes)
    };
  };

  // Every visible task is listed, even with no status yet: that is what
  // the legacy routine screen showed. Entries only overlay the status.
  const catalogue = typeof repo.tasks === 'function' ? repo.tasks() : [];
  const civil = parseISO(iso);

  for (const task of catalogue) {
    if (task.archived) continue;
    if (civil && !isTaskVisible(task, civil)) continue;
    seen.add(task.id);
    rows.push(row(task, byTask.get(task.id)));
  }

  // Entries without a catalogue task (archived-zone history, orphans).
  for (const entry of entries) {
    if (seen.has(entry.task_id) || entry.archived) continue;
    rows.push(row({ id: entry.task_id, area: entry.area, head: entry.head }, entry));
  }

  // Linear by time, never grouped by category.
  rows.sort(
    (a, b) => (a.minutes ?? 9999) - (b.minutes ?? 9999) || a.area.localeCompare(b.area)
  );

  return {
    header: buildHeaderView(repo, iso),
    sections: ROUTINE_SECTIONS.map((section) => ({
      ...section,
      tasks: rows.filter((task) => task.section === section.key)
    }))
  };
}

/* ── health ────────────────────────────────────────────────────── */

/** "9:20 AM" for minutes since midnight (wrapping). */
function clockLabel(minutes) {
  const value = ((Number(minutes) % 1440) + 1440) % 1440;
  const hour = Math.floor(value / 60);
  const suffix = hour >= 12 ? 'PM' : 'AM';
  return `${hour % 12 || 12}:${String(value % 60).padStart(2, '0')} ${suffix}`;
}

function hourLabel(hour) {
  const value = ((Number(hour) % 24) + 24) % 24;
  return `${value % 12 || 12} ${value < 12 ? 'am' : 'pm'}`;
}

function formatInterval(minutes) {
  const value = Math.max(5, Number(minutes) || 60);
  if (value >= 60 && value % 60 === 0) {
    const hours = value / 60;
    return `${hours} hour${hours === 1 ? '' : 's'}`;
  }
  return `${value} min`;
}

/** Default health window: 9 am to 6 pm. */
export const HEALTH_WINDOW = Object.freeze({ start: 9, end: 18 });

/** Minutes between slots for the built-in time habits. */
const HEALTH_INTERVALS = Object.freeze({ water: 20, break_count: 60 });

/** Icons a custom habit can get (picked at random when it is created). */
export const HEALTH_ICONS = Object.freeze([
  'leaf', 'smile', 'droplet', 'walk', 'clock', 'health', 'workout', 'food', 'notes', 'transform'
]);

function readSettingJSON(repo, key, fallback) {
  try {
    const raw = typeof repo.setting === 'function' ? repo.setting(key, '') : '';
    return raw ? JSON.parse(raw) : fallback;
  } catch (_) {
    return fallback;
  }
}

function clampWindow(value, fallback = HEALTH_WINDOW) {
  const start = Number.isFinite(Number(value && value.start)) ? Number(value.start) : fallback.start;
  const end = Number.isFinite(Number(value && value.end)) ? Number(value.end) : fallback.end;
  const safeStart = Math.max(0, Math.min(23, Math.round(start)));
  const safeEnd = Math.max(safeStart + 1, Math.min(24, Math.round(end)));
  return { start: safeStart, end: safeEnd };
}

function slotMinutes(window, interval) {
  const step = Math.max(5, Number(interval) || 60);
  const total = Math.max(0, Math.round(((window.end - window.start) * 60) / step));
  return Array.from({ length: total }, (_, index) => window.start * 60 + index * step);
}

export function buildHealthView(repo, iso) {
  const h = repo.health(iso);

  // Per-slot state lives in settings as JSON, so individual buttons can
  // be toggled (a plain count cannot represent gaps).
  const slotsKey = `health.slots.${iso}`;
  const slots = readSettingJSON(repo, slotsKey, {});
  const windows = readSettingJSON(repo, 'health.windows', {});
  const custom = readSettingJSON(repo, 'health.custom', []);

  const base = [
    { key: 'water', label: 'Water', icon: ICONS.droplet, value: h.water, target: h.water_target, kind: 'time', interval: HEALTH_INTERVALS.water },
    { key: 'break_count', label: 'Break', icon: ICONS.walk, value: h.break_count, target: h.break_target, kind: 'time', interval: HEALTH_INTERVALS.break_count },
    { key: 'hair', label: 'Hair routine', icon: ICONS.scissors, value: h.hair, target: h.hair_target, kind: 'count' },
    { key: 'face', label: 'Skin routine', icon: ICONS.smile, value: h.face, target: h.face_target, kind: 'count' },
    { key: 'teeth', label: 'Teeth routine', icon: ICONS.tooth, value: h.teeth, target: h.teeth_target, kind: 'count' }
  ];

  const fromCustom = (Array.isArray(custom) ? custom : []).map((item, index) => ({
    key: String(item.id || `custom-${index}`),
    id: String(item.id || `custom-${index}`),
    label: String(item.title || 'Custom'),
    icon: ICONS[item.icon] || ICONS.leaf,
    iconKey: String(item.icon || 'leaf'),
    value: 0,
    target: 0,
    kind: 'time',
    interval: Math.max(5, Number(item.interval) || 60),
    window: clampWindow({ start: item.start, end: item.end }),
    custom: true
  }));

  const counts = readSettingJSON(repo, 'health.counts', {});
  const hidden = readSettingJSON(repo, 'health.hidden', []);

  const habits = [
    ...base.map((habit) => {
      if (habit.kind !== 'time') return habit;
      const stored = windows[habit.key] || {};
      return {
        ...habit,
        window: clampWindow(stored),
        interval: Math.max(5, Number(stored.interval) || habit.interval)
      };
    }),
    ...fromCustom
  ]
    .filter((habit) => !hidden.includes(habit.key))
    .map((habit) => {
    const storedSlots = Array.isArray(slots[habit.key]) ? slots[habit.key] : null;
    const times = habit.kind === 'time' ? slotMinutes(habit.window, habit.interval) : null;
    const target = times
      ? times.length
      : Math.max(1, Number(counts[habit.key]) || Number(habit.target) || 1);
    const value = Math.max(0, Number(habit.value) || 0);
    const onSet = new Set(
      storedSlots || Array.from({ length: Math.min(value, target || value) }, (_, index) => index + 1)
    );

    const hint = times
      ? habit.key === 'break_count'
        ? `${hourLabel(habit.window.start)} – ${hourLabel(habit.window.end)} · 5 min break every ${formatInterval(habit.interval)}`
        : `${hourLabel(habit.window.start)} – ${hourLabel(habit.window.end)} · every ${formatInterval(habit.interval)}`
      : 'Tap each time you do it';

    return {
      ...habit,
      value: onSet.size,
      target,
      pct: pct(onSet.size, target),
      hint,
      editable: true,
      intervalText: times ? formatInterval(habit.interval) : '',
      grid: (times || Array.from({ length: target }, (_, index) => null)).map((minutes, index) => ({
        slot: index + 1,
        on: onSet.has(index + 1),
        time: minutes === null ? '' : clockLabel(minutes),
        sub: habit.key === 'break_count' ? '5 min' : ''
      }))
    };
  });

  return {
    date: iso,
    habits,
    customCount: fromCustom.length,
    hidden: hidden.map((key) => ({
      key,
      label: (base.find((habit) => habit.key === key) || {}).label || key
    })),
    defaultWindow: HEALTH_WINDOW,
    iconOptions: HEALTH_ICONS,
    savedAt: h.saved_at
  };
}

/* ── workout ──────────────────────────────────────────────────── */

/** The exercises shipped with the app, used until the list is edited. */
export const DEFAULT_WORKOUTS = Object.freeze([
  { id: 'push-ups', name: 'Push ups', kind: 'physical', burn: 30, time: '06:15' },
  { id: 'squats', name: 'Squats', kind: 'physical', burn: 40, time: '06:25' },
  { id: 'plank', name: 'Plank', kind: 'physical', burn: 20, time: '06:35' },
  { id: 'running', name: 'Running', kind: 'physical', burn: 150, time: '17:30' },
  { id: 'jumping-jacks', name: 'Jumping jacks', kind: 'physical', burn: 25, time: '17:45' },
  { id: 'dumbbell', name: 'Dumbbell', kind: 'physical', burn: 80, time: '18:30' },
  { id: 'yoga', name: 'Yoga', kind: 'mind', burn: 60, time: '18:00' },
  { id: 'meditation', name: 'Meditation', kind: 'mind', burn: 10, time: '18:20' }
]);

export const WORKOUT_KINDS = Object.freeze([
  { key: 'physical', label: 'Physical' },
  { key: 'mind', label: 'Mind' }
]);

/** The exercise catalogue (setting), falling back to the shipped list. */
function readWorkouts(repo) {
  const stored = readSettingJSON(repo, 'workout.items', DEFAULT_WORKOUTS);
  return Array.isArray(stored) && stored.length ? stored : DEFAULT_WORKOUTS;
}

export const WORKOUT_ID_SETTING = 'workout.taskIds';

/**
 * To Do task ids shown on the Workout tab. Until the list is saved,
 * start from the plain exercise/walk tasks - an old database with burn
 * values on chores must not flood the workout list.
 */
export function workoutTaskIds(repo) {
  const stored = readSettingJSON(repo, WORKOUT_ID_SETTING, null);
  if (Array.isArray(stored)) return stored.map(String);

  return (typeof repo.tasks === 'function' ? repo.tasks() : [])
    .filter((task) => /^(exercise|walk)$/i.test(String(task.area || '').trim()))
    .map((task) => String(task.id));
}

export function buildWorkoutView(repo, iso) {
  const h = repo.health(iso);
  const entries = repo.entriesForDate(iso);
  const byTask = new Map(entries.map((entry) => [entry.task_id, entry]));
  const civil = parseISO(iso);
  // The watch/other split is display state; the database keeps the total.
  const watchSteps = Math.max(0, Number(readSettingJSON(repo, `activity.watch_steps.${iso}`, 0)) || 0);

  // The To Do tasks the user marked as workouts (setting), so a stray
  // burn value on a chore never counts as one.
  const workoutIds = new Set(workoutTaskIds(repo));

  const tasks = (typeof repo.tasks === 'function' ? repo.tasks() : [])
    .filter((task) => !task.archived && workoutIds.has(String(task.id)))
    .filter((task) => !civil || isTaskVisible(task, civil))
    .map((task) => {
      const entry = byTask.get(task.id) || {};
      return {
        id: task.id,
        area: task.area,
        category: task.head || 'HEALTH',
        burn: Number(task.burn_calories) || 0,
        planned: entry.planned_time || task.planned_time || '',
        status: entry.status || '',
        statusLabel: statusLabel(entry.status),
        glyph: statusGlyph(entry.status)
      };
    })
    .sort((a, b) => (minutesOfTime(a.planned) ?? 9999) - (minutesOfTime(b.planned) ?? 9999));

  const burned = tasks
    .filter((task) => task.status === 'YES')
    .reduce((sum, task) => sum + task.burn, 0);

  // Two containers, each split at noon: morning (till 12 PM) and
  // afternoon (12 PM – 12 AM).
  const groups = [
    { key: 'physical', label: 'Physical', morning: [], afternoon: [] },
    { key: 'mind', label: 'Mind', morning: [], afternoon: [] }
  ];
  for (const task of tasks) {
    const group = /MIND/i.test(task.category) ? groups[1] : groups[0];
    const minutes = minutesOfTime(task.planned);
    const bucket = minutes !== null && minutes >= 720 ? group.afternoon : group.morning;
    bucket.push(task);
  }

  return {
    date: iso,
    activity: [
      { key: 'cycling_m', label: 'Cycling (min)', value: h.cycling_m },
      { key: 'skipping', label: 'Skipping (min)', value: h.skipping }
    ],
    steps: {
      phone: Math.max(0, (Number(h.steps) || 0) - watchSteps),
      watch: watchSteps,
      total: Math.max(0, Number(h.steps) || 0)
    },
    groups,
    items: tasks,
    tasks,
    burned,
    canEdit: false
  };
}

/* ── notes ────────────────────────────────────────────────────── */

export function buildNotesView(repo, iso) {
  const grouped = repo.notes(iso);
  const progress = repo.notesProgress(iso);

  // Review of the last 7 days (today first), so old notes are not lost
  // once the day changes.
  const recent = [];
  for (let offset = 0; offset <= 6; offset++) {
    const day = offset === 0 ? iso : addDaysISO(iso, -offset);
    const items = [];
    for (const [category, list] of Object.entries(repo.notes(day))) {
      for (const item of list) {
        if (!String(item.text || '').trim()) continue;
        items.push({
          category,
          label: NOTE_LABELS[category] || category,
          text: item.text,
          status: item.status
        });
      }
    }
    recent.push({ date: day, label: dateLabel(day) || day, items, total: items.length });
  }

  return {
    date: iso,
    categories: Object.keys(grouped).map((key) => ({
      key,
      label: NOTE_LABELS[key] || key,
      items: grouped[key],
      progress: progress[key] || { total: 0, done: 0, pct: 0 }
    })),
    recent
  };
}

/* ── food ─────────────────────────────────────────────────────── */

/** Food is grouped into the day's parts, like the routine sections. */
export const FOOD_SECTIONS = Object.freeze([
  { key: 'morning', label: 'Morning', meals: ['Breakfast', 'Morning Break'] },
  { key: 'lunch', label: 'Lunch', meals: ['Lunch'] },
  { key: 'evening', label: 'Evening', meals: ['Evening Snack'] },
  { key: 'dinner', label: 'Dinner', meals: ['Dinner'] }
]);

export function buildFoodView(repo, iso) {
  const entries = repo.foodEntries(iso);
  const totals = sumFoodEntries(entries);
  const catalogue = typeof repo.foods === 'function' ? repo.foods() : [];

  const optionsFor = (meal) =>
    catalogue
      .filter((food) =>
        String(food.meal_types || '')
          .split(',')
          .map((name) => name.trim())
          .includes(meal)
      )
      .map((food) => ({
        name: food.name,
        slot: slotForFood(food) || 'main',
        calories: Number(food.calories) || 0,
        protein: Number(food.protein) || 0
      }));

  const meals = MEALS.map((meal) => {
    const items = entries.filter((entry) => entry.meal === meal);
    return {
      meal,
      items,
      totals: mealTotals(items),
      options: optionsFor(meal)
    };
  });

  const stored = repo.nutrition(iso);
  const computed = nutritionDay({ foodCalories: totals.calories });

  const nutrition = stored
    ? {
        source: 'stored',
        target: stored.target,
        consumed: stored.food_consumed,
        foodDeficit: stored.food_deficit,
        workoutBurn: stored.workout_burn,
        watchBurn: stored.watch_burn,
        deficit: stored.total_deficit,
        status: stored.status
      }
    : {
        source: 'computed',
        target: computed.target,
        consumed: computed.foodConsumed,
        foodDeficit: computed.foodDeficit,
        workoutBurn: computed.workoutBurn,
        watchBurn: computed.watchBurn,
        deficit: computed.totalDeficit,
        status: computed.status
      };

  const sections = FOOD_SECTIONS.map((section) => {
    const sectionMeals = meals.filter((meal) => section.meals.includes(meal.meal));
    const items = sectionMeals.flatMap((meal) => meal.items);
    return { ...section, meals: sectionMeals, totals: mealTotals(items) };
  });

  return {
    date: iso,
    meals,
    sections,
    totals,
    nutrition,
    empty: entries.length === 0 && !stored
  };
}

/* ── reminders ───────────────────────────────────────────────── */

const REMINDER_ICONS = Object.freeze({
  birthday: ICONS.gift,
  anniversary: ICONS.health,
  reminder: ICONS.clock
});

/** Human distance to a date: "today", "in 5 days", "3 days ago". */
export function relativeDays(days) {
  if (days === null || days === undefined) return '';
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days === -1) return 'yesterday';
  return days > 0 ? `in ${days} days` : `${-days} days ago`;
}

export function buildRemindersView(repo, iso) {
  const today = parseISO(iso);

  const items = repo
    .calendarItems()
    .map((item) => {
      const date = parseISO(item.date);
      const days = date ? diffDays(today, date) : null;
      return {
        ...item,
        icon: REMINDER_ICONS[item.type] || '⏰',
        days,
        distance: relativeDays(days),
        label: dateLabel(item.date)
      };
    })
    .sort(
      (a, b) =>
        (a.date || '9999-99-99').localeCompare(b.date || '9999-99-99') ||
        (a.time || '').localeCompare(b.time || '') ||
        a.title.localeCompare(b.title)
    );

  return {
    date: iso,
    upcoming: items.filter((item) => item.days === null || item.days >= 0),
    past: items.filter((item) => item.days !== null && item.days < 0),
    offsets: readSettingJSON(repo, 'reminder.offsets', [])
  };
}

/* ── countdown ───────────────────────────────────────────────── */

export function buildCountdownView(repo, iso) {
  const today = parseISO(iso);

  const countdowns = repo
    .countdowns()
    .map((countdown) => {
      const deadline = parseISO(countdown.deadline);
      const daysLeft = deadline ? diffDays(today, deadline) : null;
      return {
        ...countdown,
        daysLeft,
        distance: relativeDays(daysLeft),
        label: dateLabel(countdown.deadline),
        past: daysLeft !== null && daysLeft < 0
      };
    })
    .sort((a, b) => (a.deadline || '9999').localeCompare(b.deadline || '9999'));

  return { date: iso, countdowns };
}

/* ── aims ──────────────────────────────────────────────────── */

export function buildAimsView(repo, iso = '') {
  const aims = repo.aims().map((aim) => {
    const entries = repo.aimEntries(aim.id);
    return {
      ...aim,
      entries,
      entryCount: entries.length,
      lastEntry: entries.length ? entries[entries.length - 1] : null,
      startLabel: dateLabel(aim.start_date)
    };
  });

  return { date: iso, aims };
}

/* ── dashboard ────────────────────────────────────────────────── */

const EMPTY_HISTORY = Object.freeze({
  days: 0, entries: 0, yes: 0, no: 0, partial: 0,
  firstDate: '', lastDate: '',
  healthDays: 0, workDays: 0, workReported: 0,
  notesDone: 0, notesTotal: 0, countdownsActive: 0, aims: 0,
  recent: []
});

export function buildDashboardView(repo, iso, month = '') {
  const history = typeof repo.history === 'function' ? repo.history() : { ...EMPTY_HISTORY };
  const streak = repo.streak(iso);

  // The heat map never follows the selected date: it always shows the
  // current month (or the month chosen above it) with real "upcoming" days.
  const today = todayISO();
  const monthKey = /^\d{4}-\d{2}$/.test(String(month))
    ? String(month)
    : today.slice(0, 7);
  const [year, monthNumber] = monthKey.split('-').map(Number);
  const daysInMonth = new Date(year, monthNumber, 0).getDate();
  const firstDow = (new Date(year, monthNumber - 1, 1).getDay() + 6) % 7; // Monday first

  const rows = typeof repo.completionDays === 'function'
    ? repo.completionDays(`${monthKey}-01`, `${monthKey}-${pad2(daysInMonth)}`)
    : [];
  const byDate = new Map(rows.map((row) => [row.date, row]));

  // The heat percentage is against the day's whole task list, not only
  // the tasks that happened to be marked: 1 of 100 done stays deep red.
  const catalogue = typeof repo.tasks === 'function' ? repo.tasks() : [];

  const days = Array.from({ length: daysInMonth }, (_, index) => {
    const date = `${monthKey}-${pad2(index + 1)}`;
    const stat = byDate.get(date);
    const civil = parseISO(date);
    const expected = catalogue.filter(
      (task) => !task.archived && (!civil || isTaskVisible(task, civil))
    ).length;
    const total = Math.max(stat ? stat.total : 0, expected);

    return {
      date,
      day: index + 1,
      pct: stat ? (total > 0 ? Math.round((stat.yes / total) * 100) : stat.pct) : null,
      yes: stat ? stat.yes : 0,
      total,
      future: date > today
    };
  });

  const elapsed = days.filter((day) => !day.future);
  const tracked = elapsed.filter((day) => day.pct !== null);
  const yes = tracked.reduce((sum, day) => sum + day.yes, 0);
  const total = tracked.reduce((sum, day) => sum + day.total, 0);
  const peak = tracked.reduce((best, day) => (!best || day.pct > best.pct ? day : best), null);
  const weak = tracked.reduce((worst, day) => (!worst || day.pct < worst.pct ? day : worst), null);

  return {
    date: iso,
    history,
    streak: { current: streak.current, longest: streak.longest, total: streak.total },
    today: buildHeaderView(repo, iso),
    overallPct: pct(history.yes, history.yes + history.no + history.partial),
    notesPct: pct(history.notesDone, history.notesTotal),
    workPct: pct(history.workReported, history.workDays),
    month: {
      key: monthKey,
      label: `${MONTH_NAMES[monthNumber - 1]} ${year}`,
      firstDow,
      days,
      stats: {
        tracked: tracked.length,
        untracked: Math.max(0, elapsed.length - tracked.length),
        completion: pct(yes, total),
        avgDone: tracked.length ? Math.round((yes / tracked.length) * 10) / 10 : 0,
        yes,
        total,
        peak,
        weak
      }
    }
  };
}

/* ── work plan ───────────────────────────────────────────────── */

const EMPTY_WORK_DAY = Object.freeze({
  planned_report: '',
  planned_occurrence: '',
  actual_report: '',
  actual_occurrence: '',
  additional_report: '',
  notes: '',
  skipped: 0
});

// 0 = Sunday (matches src/core/datetime.js).
const WORK_DAY_NAMES = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

function pad2(value) {
  return String(value).padStart(2, '0');
}

function addDaysISO(iso, days) {
  const civil = parseISO(iso);
  if (!civil) return iso;
  const date = new Date(civil.y, civil.m0, civil.d + days);
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function weekdayName(iso) {
  const civil = parseISO(iso);
  return civil ? WORK_DAY_NAMES[dayOfWeek(civil)] : '';
}

export function buildWorkView(repo, iso) {
  const stored = typeof repo.workDay === 'function' ? repo.workDay(iso) : null;
  const today = todayISO();

  // skipped: 0 = none, 1 = skipped, 2 = leave (the sheet only has a flag,
  // so the two tick boxes share it).
  const statusOf = (row) => {
    if (Number(row.skipped) === 2) return 'leave';
    if (Number(row.skipped) === 1) return 'skipped';
    if (row.actual_report) return 'reported';
    return String(row.date || '') > today ? 'upcoming' : 'pending';
  };

  const label = (row) => ({
    ...row,
    day_name: row.day_name || weekdayName(row.date),
    skippedFlag: Number(row.skipped) === 1,
    leave: Number(row.skipped) === 2,
    planned: row.planned_report
      ? `${row.planned_report}${row.planned_occurrence ? ` ×${row.planned_occurrence}` : ''}`
      : '',
    actual: row.actual_report
      ? `${row.actual_report}${row.actual_occurrence ? ` ×${row.actual_occurrence}` : ''}`
      : '',
    done: Boolean(row.actual_report),
    status: statusOf(row)
  });

  const day = label({ date: iso, ...EMPTY_WORK_DAY, ...(stored || {}) });

  const all = (typeof repo.workDays === 'function' ? repo.workDays() : []).map(label);
  const byDate = new Map(all.map((row) => [row.date, row]));

  const month = String(iso || '').slice(0, 7);
  const monthDays = all.filter((row) => String(row.date || '').startsWith(month));

  const civil = parseISO(iso) || { y: new Date().getFullYear(), m0: new Date().getMonth(), d: 1 };
  const offsetToMonday = (dayOfWeek(civil) + 6) % 7;
  const weekStart = addDaysISO(iso, -offsetToMonday);
  const weekEnd = addDaysISO(weekStart, 6);
  const weekDays = all.filter((row) => row.date >= weekStart && row.date <= weekEnd);

  // Upcoming month: every day is generated so the whole month can be planned.
  let planYear = civil.y;
  let planMonth0 = civil.m0 + 1;
  if (planMonth0 > 11) {
    planMonth0 = 0;
    planYear += 1;
  }
  const planMonth = `${planYear}-${pad2(planMonth0 + 1)}`;
  const planLength = new Date(planYear, planMonth0 + 1, 0).getDate();
  const planDays = Array.from({ length: planLength }, (_, index) => {
    const date = `${planMonth}-${pad2(index + 1)}`;
    return label({ date, ...EMPTY_WORK_DAY, ...(byDate.get(date) || {}) });
  });

  const reportOptions = [...new Set(
    all.flatMap((row) => [row.planned_report, row.actual_report]).filter(Boolean)
  )].sort();

  // Report names can be managed in Master; hidden ones disappear from
  // the pickers (their work days stay untouched).
  const storedReports = readSettingJSON(repo, 'work.reports', null);
  const hiddenReports = readSettingJSON(repo, 'work.reports.hidden', []);
  const reportCatalogue = (Array.isArray(storedReports) ? storedReports : reportOptions)
    .filter((name) => !hiddenReports.includes(name))
    .sort();

  return {
    date: iso,
    today,
    day,
    exists: Boolean(stored),
    canEdit: typeof repo.saveWorkDay === 'function',
    month,
    monthDays,
    monthProgress: {
      done: monthDays.filter((row) => row.done).length,
      total: monthDays.length
    },
    week: { start: weekStart, end: weekEnd, days: weekDays },
    monthToDate: { days: monthDays },
    plan: { month: planMonth, days: planDays },
    reportOptions: reportCatalogue
  };
}

/* ── master data ─────────────────────────────────────────────── */

/** Food catalogue cards are grouped by eating session. */
export const FOOD_SESSIONS = Object.freeze([
  { key: 'early', label: 'EARLY MORNING' },
  { key: 'morning', label: 'MORNING' },
  { key: 'morning-break', label: 'MORNING BREAK' },
  { key: 'lunch', label: 'LUNCH' },
  { key: 'evening-break', label: 'EVENING BREAK' },
  { key: 'dinner', label: 'DINNER' }
]);

/** A food's sessions from its free-text meal types. */
export function foodSessionKeys(food) {
  const tokens = String((food && food.meal_types) || '')
    .split(',')
    .map((token) => token.trim().toLowerCase())
    .filter(Boolean);

  const keys = new Set();
  for (const token of tokens) {
    if (token.includes('early')) keys.add('early');
    else if (token.includes('morning break') || token.includes('morning snack')) keys.add('morning-break');
    else if (token.includes('breakfast') || token === 'morning') keys.add('morning');
    else if (token.includes('lunch')) keys.add('lunch');
    else if (token.includes('evening')) keys.add('evening-break');
    else if (token.includes('dinner') || token.includes('night')) keys.add('dinner');
  }
  return [...keys];
}

export function buildMasterView(repo, iso = '') {
  const tasks = typeof repo.tasks === 'function' ? repo.tasks() : [];
  const foods = typeof repo.foods === 'function' ? repo.foods() : [];
  const workDays = typeof repo.workDays === 'function' ? repo.workDays() : [];

  const reportOptions = [...new Set(
    workDays.flatMap((row) => [row.planned_report, row.actual_report]).filter(Boolean)
  )].sort();

  const storedReports = readSettingJSON(repo, 'work.reports', null);
  const hiddenReports = readSettingJSON(repo, 'work.reports.hidden', []);
  const workoutIds = new Set(workoutTaskIds(repo));

  const rows = tasks
    .map((task) => {
      const raw = String(task.alternate_days || '').trim();
      const parts = raw.split('|');
      const dayPart = raw.startsWith('Week') ? '' : parts[0] || '';
      const weekPart = parts[1] || (raw.startsWith('Week') ? raw : '');
      return {
        ...task,
        category: task.head || 'OTHER',
        workout: workoutIds.has(String(task.id)),
        minutes: minutesOfTime(task.planned_time),
        range: parseTimeRange(task.planned_time),
        dayTokens: dayPart.split(',').map((day) => day.trim().toUpperCase()).filter(Boolean),
        weekPart: weekPart.trim()
      };
    })
    .sort(
      (a, b) => (a.minutes ?? 9999) - (b.minutes ?? 9999) || a.area.localeCompare(b.area)
    );

  const foodRows = foods.map((food) => ({
    ...food,
    calories: Number(food.calories) || 0,
    protein: Number(food.protein) || 0
  }));

  return {
    tasks: rows,
    sections: ROUTINE_SECTIONS.map((section) => ({
      ...section,
      tasks: rows.filter((task) => sectionOf(task.minutes) === section.key)
    })),
    alternateOptions: rows.map((task) => ({ id: task.id, area: task.area })),
    canEditTasks: typeof repo.saveTask === 'function',
    foods: foodRows,
    foodSections: FOOD_SESSIONS.map((session) => ({
      ...session,
      foods: foodRows.filter((food) => foodSessionKeys(food).includes(session.key))
    })),
    unassignedFoods: foodRows.filter((food) => foodSessionKeys(food).length === 0),
    canEditFoods: typeof repo.saveFood === 'function',
    work: {
      date: iso,
      reports: (Array.isArray(storedReports) ? storedReports : reportOptions)
        .filter((name) => !hiddenReports.includes(name))
        .sort(),
      hiddenReports: hiddenReports.slice().sort(),
      canEdit: typeof repo.saveWorkDay === 'function' && typeof repo.setSetting === 'function'
    }
  };
}

/* ── app ───────────────────────────────────────────────────────── */

/**
 * One view for any route. The app shell calls this on every state
 * change; unknown tabs fall back to routine.
 */
export function buildRouteView(repo, route, ui = {}) {
  const { tab, date } = route;
  const tabs = Object.keys(TAB_META).map((key) => ({
    key,
    ...TAB_META[key],
    active: key === tab
  }));

  if (tab === 'health') return { tab, tabs, health: buildHealthView(repo, date) };
  if (tab === 'workout') return { tab, tabs, workout: buildWorkoutView(repo, date) };
  if (tab === 'food') return { tab, tabs, food: buildFoodView(repo, date) };
  if (tab === 'notes') return { tab, tabs, notes: buildNotesView(repo, date) };
  if (tab === 'rem') return { tab, tabs, reminders: buildRemindersView(repo, date) };
  if (tab === 'countdown') return { tab, tabs, countdown: buildCountdownView(repo, date) };
  if (tab === 'transform') return { tab, tabs, aims: buildAimsView(repo, date) };
  if (tab === 'dashboard') return { tab, tabs, dashboard: buildDashboardView(repo, date, ui.dashMonth) };
  if (tab === 'work') return { tab, tabs, work: buildWorkView(repo, date) };
  if (tab === 'master') return { tab, tabs, master: buildMasterView(repo, date) };
  if (tab === 'routine') return { tab, tabs, routine: buildRoutineView(repo, date) };
  return { tab, tabs, dashboard: buildDashboardView(repo, date) };
}
