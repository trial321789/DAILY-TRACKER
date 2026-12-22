/**
 * Routine visibility rules.
 * ═══════════════════════════════════════════════════════════════════
 * Ported from Code.js `parseDays` / `checkAlternateDay`. The rules are
 * data, not UI: changing them changes which tasks appear on which day,
 * so the legacy week parity is preserved exactly (see core/datetime.js).
 */

import { dayOfWeek, legacyWeekNumber, isValidCivil } from '../core/datetime.js';

const DAY_MAP = Object.freeze({
  SUN: 0, SUNDAY: 0,
  MON: 1, MONDAY: 1,
  TUE: 2, TUESDAY: 2,
  WED: 3, WEDNESDAY: 3,
  THU: 4, THURSDAY: 4,
  FRI: 5, FRIDAY: 5,
  SAT: 6, SATURDAY: 6
});

/** "MON,WED" -> [1, 3]; unknown tokens are ignored. */
export function parseDayList(rule) {
  const out = [];
  for (const raw of String(rule || '').split(',')) {
    const value = DAY_MAP[raw.trim().toUpperCase()];
    if (value !== undefined && !out.includes(value)) out.push(value);
  }
  return out;
}

/**
 * Legacy visibility predicate.
 * @param {string} rule  MASTER DATA "Alternate Days" cell
 * @param {number} dow   0 = Sunday .. 6 = Saturday
 * @param {boolean} isWeekA  legacy week parity
 */
export function checkAlternateDay(rule, dow, isWeekA) {
  if (!rule) return true;

  let days;
  let weekFilter = null;

  if (String(rule).includes('|')) {
    const parts = String(rule).split('|');
    days = parseDayList(parts[0]);
    weekFilter = parts[1];
  } else if (String(rule).startsWith('Week')) {
    weekFilter = rule;
    days = [0, 1, 2, 3, 4, 5, 6];
  } else {
    days = parseDayList(rule);
  }

  if (weekFilter === 'WeekA' && !isWeekA) return false;
  if (weekFilter === 'WeekB' && isWeekA) return false;
  if (days.length > 0 && !days.includes(dow)) return false;
  return true;
}

/** True when a task should appear on a given civil date. */
export function isTaskVisible(task, civilDate) {
  if (!task || !isValidCivil(civilDate)) return false;
  const rule = task.alternate_days ?? task.alternateDays ?? '';
  return checkAlternateDay(
    rule,
    dayOfWeek(civilDate),
    legacyWeekNumber(civilDate) % 2 === 0
  );
}

/** Filter a task list for one day, preserving input order. */
export function tasksForDate(tasks, civilDate) {
  return (tasks || []).filter((task) => isTaskVisible(task, civilDate));
}
