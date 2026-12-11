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

import { dateLabel, statusGlyph, statusLabel, pct, counter, progressText } from './format.js';
import { MEALS, mealTotals, slotForFood } from '../domain/food.js';
import { sumFoodEntries, nutritionDay } from '../domain/nutrition.js';
import { isTaskVisible } from '../domain/schedule.js';
import { parseISO, diffDays } from '../core/datetime.js';

export const NOTE_LABELS = Object.freeze({
  positive: 'Positive',
  improve: 'Improve',
  common: 'Common',
  learned: 'Learned',
  office: 'Office'
});

export const TAB_META = Object.freeze({
  routine: { icon: '📋', label: 'Routine' },
  health: { icon: '💚', label: 'Health' },
  food: { icon: '🍽️', label: 'Food' },
  notes: { icon: '📝', label: 'Notes' },
  rem: { icon: '📅', label: 'Reminders' },
  countdown: { icon: '⏳', label: 'Countdown' },
  transform: { icon: '🎯', label: 'Aims' },
  dashboard: { icon: '📊', label: 'Dashboard' },
  work: { icon: '💼', label: 'Work' },
  master: { icon: '🗂️', label: 'Master' }
});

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
  const groups = [];
  const index = new Map();
  const seen = new Set();

  const push = (head, task) => {
    if (!index.has(head)) {
      const group = { head, tasks: [] };
      index.set(head, group);
      groups.push(group);
    }
    index.get(head).tasks.push(task);
  };

  const row = (id, area, entry = {}) => ({
    id,
    area,
    status: entry.status || '',
    glyph: statusGlyph(entry.status),
    statusLabel: statusLabel(entry.status),
    planned: entry.planned_time || '',
    actual: entry.actual_time || '',
    reason: entry.reason || ''
  });

  // Every visible task is listed, even with no status yet: that is what
  // the legacy routine screen showed. Entries only overlay the status.
  const catalogue = typeof repo.tasks === 'function' ? repo.tasks() : [];
  const civil = parseISO(iso);

  for (const task of catalogue) {
    if (task.archived) continue;
    if (civil && !isTaskVisible(task, civil)) continue;
    seen.add(task.id);
    push(task.head || 'Other', row(task.id, task.area, byTask.get(task.id)));
  }

  // Entries without a catalogue task (archived-zone history, orphans).
  for (const entry of entries) {
    if (seen.has(entry.task_id) || entry.archived) continue;
    push(entry.head || 'Other', row(entry.task_id, entry.area, entry));
  }

  return {
    header: buildHeaderView(repo, iso),
    groups,
    streak: repo.streak(iso)
  };
}

/* ── health ────────────────────────────────────────────────────── */

export function buildHealthView(repo, iso) {
  const h = repo.health(iso);

  const habits = [
    { key: 'water', label: 'Water', icon: '💧', value: h.water, target: h.water_target },
    { key: 'break_count', label: 'Break', icon: '🚶', value: h.break_count, target: h.break_target },
    { key: 'hair', label: 'Hair', icon: '💇', value: h.hair, target: h.hair_target },
    { key: 'face', label: 'Face', icon: '🧴', value: h.face, target: h.face_target },
    { key: 'teeth', label: 'Teeth', icon: '🪥', value: h.teeth, target: h.teeth_target }
  ].map((habit) => ({
    ...habit,
    pct: pct(habit.value, habit.target),
    text: counter('', habit.value, habit.target).trim()
  }));

  return {
    date: iso,
    habits,
    activity: [
      { key: 'steps', label: 'Steps', icon: '👟', value: h.steps },
      { key: 'cycling_m', label: 'Cycling', icon: '🚴', value: h.cycling_m },
      { key: 'skipping', label: 'Skipping', icon: '🪢', value: h.skipping }
    ],
    savedAt: h.saved_at
  };
}

/* ── notes ────────────────────────────────────────────────────── */

export function buildNotesView(repo, iso) {
  const grouped = repo.notes(iso);
  const progress = repo.notesProgress(iso);

  return {
    date: iso,
    categories: Object.keys(grouped).map((key) => ({
      key,
      label: NOTE_LABELS[key] || key,
      items: grouped[key],
      progress: progress[key] || { total: 0, done: 0, pct: 0 }
    }))
  };
}

/* ── food ─────────────────────────────────────────────────────── */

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

  return {
    date: iso,
    meals,
    totals,
    nutrition,
    empty: entries.length === 0 && !stored
  };
}

/* ── reminders ───────────────────────────────────────────────── */

const REMINDER_ICONS = Object.freeze({
  birthday: '🎂',
  anniversary: '💍',
  reminder: '⏰'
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
    past: items.filter((item) => item.days !== null && item.days < 0)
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

export function buildDashboardView(repo, iso) {
  const streak = repo.streak(iso);
  const nutrition = repo.nutrition(iso);
  const health = repo.health(iso);
  const notes = repo.notesProgress(iso);

  const noteTotals = Object.values(notes).reduce(
    (sum, value) => ({ done: sum.done + value.done, total: sum.total + value.total }),
    { done: 0, total: 0 }
  );

  return {
    date: iso,
    header: buildHeaderView(repo, iso),
    byHead: repo.completionByHead(iso),
    streak: {
      current: streak.current,
      longest: streak.longest,
      total: streak.total,
      today: streak.today,
      windowStart: streak.days.length ? streak.days[0].date : '',
      windowEnd: streak.days.length ? streak.days[streak.days.length - 1].date : ''
    },
    nutrition: nutrition
      ? {
          calories: nutrition.food_consumed,
          target: nutrition.target,
          workoutBurn: nutrition.workout_burn,
          watchBurn: nutrition.watch_burn,
          deficit: nutrition.total_deficit,
          status: nutrition.status
        }
      : null,
    health: {
      water: health.water,
      break: health.break_count,
      steps: health.steps
    },
    notes: { ...noteTotals, pct: pct(noteTotals.done, noteTotals.total) }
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

export function buildWorkView(repo, iso) {
  const stored = typeof repo.workDay === 'function' ? repo.workDay(iso) : null;
  const day = { date: iso, day_name: '', ...EMPTY_WORK_DAY, ...(stored || {}) };

  const all = typeof repo.workDays === 'function' ? repo.workDays() : [];
  const month = String(iso || '').slice(0, 7);
  const monthDays = all
    .filter((row) => String(row.date || '').startsWith(month))
    .map((row) => ({
      ...row,
      planned: row.planned_report
        ? `${row.planned_report}${row.planned_occurrence ? ` ×${row.planned_occurrence}` : ''}`
        : '',
      actual: row.actual_report
        ? `${row.actual_report}${row.actual_occurrence ? ` ×${row.actual_occurrence}` : ''}`
        : '',
      done: Boolean(row.actual_report)
    }));

  return {
    date: iso,
    day,
    exists: Boolean(stored),
    canEdit: typeof repo.saveWorkDay === 'function',
    month,
    monthDays,
    monthProgress: {
      done: monthDays.filter((row) => row.done).length,
      total: monthDays.length
    }
  };
}

/* ── master data ─────────────────────────────────────────────── */

export function buildMasterView(repo) {
  const tasks = typeof repo.tasks === 'function' ? repo.tasks() : [];
  const events = typeof repo.calendarItems === 'function' ? repo.calendarItems() : [];

  const groups = [];
  const byHead = new Map();
  for (const task of tasks) {
    const head = task.head || 'Other';
    if (!byHead.has(head)) {
      const group = { head, tasks: [] };
      byHead.set(head, group);
      groups.push(group);
    }
    byHead.get(head).tasks.push(task);
  }

  return {
    tasks,
    groups,
    canEditTasks: typeof repo.saveTask === 'function',
    canEditEvents: typeof repo.saveCalendarItem === 'function',
    events: events
      .map((item) => ({ ...item, icon: REMINDER_ICONS[item.type] || '⏰' }))
      .sort(
        (a, b) =>
          (a.date || '9999-99-99').localeCompare(b.date || '9999-99-99') ||
          (a.time || '').localeCompare(b.time || '') ||
          String(a.title || '').localeCompare(String(b.title || ''))
      )
  };
}

/* ── app ───────────────────────────────────────────────────────── */

/**
 * One view for any route. The app shell calls this on every state
 * change; unknown tabs fall back to routine.
 */
export function buildRouteView(repo, route) {
  const { tab, date } = route;
  const tabs = Object.keys(TAB_META).map((key) => ({
    key,
    ...TAB_META[key],
    active: key === tab
  }));

  if (tab === 'health') return { tab, tabs, health: buildHealthView(repo, date) };
  if (tab === 'food') return { tab, tabs, food: buildFoodView(repo, date) };
  if (tab === 'notes') return { tab, tabs, notes: buildNotesView(repo, date) };
  if (tab === 'rem') return { tab, tabs, reminders: buildRemindersView(repo, date) };
  if (tab === 'countdown') return { tab, tabs, countdown: buildCountdownView(repo, date) };
  if (tab === 'transform') return { tab, tabs, aims: buildAimsView(repo, date) };
  if (tab === 'dashboard') return { tab, tabs, dashboard: buildDashboardView(repo, date) };
  if (tab === 'work') return { tab, tabs, work: buildWorkView(repo, date) };
  if (tab === 'master') return { tab, tabs, master: buildMasterView(repo) };
  return { tab, tabs, routine: buildRoutineView(repo, date) };
}
