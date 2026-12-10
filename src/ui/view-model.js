/**
 * View models: read data -> everything a view needs, already formatted.
 * ═══════════════════════════════════════════════════════════════════
 * These functions only call the read half of the repository interface
 * (see src/data/repository.js). The demo adapter in demo-repository.js
 * implements the same reads, so the same view models drive the fixture
 * demo and the real SQLite app.
 *
 * No DOM here: all of this is tested in Node.
 */

import { dateLabel, statusGlyph, statusLabel, pct, counter, progressText } from './format.js';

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
  dashboard: { icon: '📊', label: 'Dashboard' }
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
  const groups = [];
  const index = new Map();

  for (const entry of repo.entriesForDate(iso)) {
    // Archived tasks are kept in the database for history but are not
    // part of today's routine list.
    if (entry.archived) continue;

    const head = entry.head || 'Other';
    if (!index.has(head)) {
      const group = { head, tasks: [] };
      index.set(head, group);
      groups.push(group);
    }
    index.get(head).tasks.push({
      id: entry.task_id,
      area: entry.area,
      status: entry.status || '',
      glyph: statusGlyph(entry.status),
      statusLabel: statusLabel(entry.status),
      planned: entry.planned_time || '',
      actual: entry.actual_time || '',
      reason: entry.reason || ''
    });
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
  if (tab === 'notes') return { tab, tabs, notes: buildNotesView(repo, date) };
  if (tab === 'dashboard') return { tab, tabs, dashboard: buildDashboardView(repo, date) };
  return { tab, tabs, routine: buildRoutineView(repo, date) };
}
