/**
 * Streak rules.
 * ═══════════════════════════════════════════════════════════════════
 * Legacy behaviour, preserved:
 *   - a manual YES forces on, a manual NO forces off
 *   - otherwise a day is ON when completion >= 70% and it has data
 *   - the window is 30 days ending on the reference date, inclusive
 *   - `current` counts backwards from the newest day
 */

import { addDays, toISO } from '../core/datetime.js';

export const STREAK_THRESHOLD = 70;
export const STREAK_WINDOW_DAYS = 30;

export function isDayOn({ pct = 0, total = 0, manual = '' } = {}) {
  const override = String(manual || '').toUpperCase();
  if (override === 'YES') return true;
  if (override === 'NO') return false;
  return total > 0 && pct >= STREAK_THRESHOLD;
}

/**
 * @param {Array<{date: string, on: boolean}>} days ascending by date
 */
export function computeStreak(days) {
  const list = Array.isArray(days) ? days : [];

  let current = 0;
  for (let i = list.length - 1; i >= 0; i--) {
    if (list[i].on) current++;
    else break;
  }

  let longest = 0;
  let run = 0;
  let total = 0;
  for (const day of list) {
    if (day.on) {
      run++;
      total++;
      if (run > longest) longest = run;
    } else {
      run = 0;
    }
  }

  return {
    current,
    longest,
    total,
    today: list.length ? Boolean(list[list.length - 1].on) : false
  };
}

/**
 * Build the same 30-day window the legacy `streakLoad()` produced.
 *
 * @param {object} input
 * @param {{y:number,m0:number,d:number}} input.endDate civil reference date
 * @param {Record<string,string>} [input.overrides] ISO date -> "YES"|"NO"
 * @param {Record<string,{pct:number,total:number}>} [input.statsByDate] ISO date -> completion
 * @param {number} [input.dayCount]
 */
export function buildStreakWindow({ endDate, overrides = {}, statsByDate = {}, dayCount = STREAK_WINDOW_DAYS }) {
  const days = [];
  const start = addDays(endDate, -(dayCount - 1));

  for (let i = 0; i < dayCount; i++) {
    const date = toISO(addDays(start, i));
    const stats = statsByDate[date] || { pct: 0, total: 0 };
    days.push({
      date,
      on: isDayOn({
        pct: stats.pct,
        total: stats.total,
        manual: overrides[date] || ''
      })
    });
  }

  return { days, ...computeStreak(days) };
}
