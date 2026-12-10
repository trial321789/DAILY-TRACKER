/**
 * LifeOS — canonical date/time core (Phase 0)
 * ═══════════════════════════════════════════════════════════════════
 * Purpose
 * -------
 * The legacy app mixes at least six date encodings and parses them in
 * many different places (Code.js and index.html). This module is the
 * single source of truth for the product rewrite.
 *
 * Canonical rules (new code MUST follow these)
 * --------------------------------------------
 *   - A calendar date is a *civil date*  ->  { y, m0, d }   (m0 = 0..11)
 *   - Storage format for a date           ->  "YYYY-MM-DD" (ISO)
 *   - Display format                      ->  "dd-MMM-yyyy"
 *   - Time-of-day                         ->  "HH:mm" (24h)
 *   - Legacy dot-time (display only)      ->  "HH.mm"
 *   - Timestamps                          ->  full ISO-8601 UTC string
 *
 * Never do `new Date('10-Dec-2026')` in new code: it relies on the
 * host's non-standard parser and shifts with timezone/DST. Use the
 * helpers below instead.
 *
 * Legacy parity
 * -------------
 * `legacyWeekNumber()` reproduces the old Week A/B parity used by
 * MASTER DATA alternate-day rules. Changing it would silently change
 * which tasks appear on which days, so it is intentionally kept
 * byte-for-byte compatible and documented as legacy.
 */

export const MONTH_NAMES = Object.freeze([
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
]);

export const MONTH_NAMES_LONG = Object.freeze([
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
]);

const MS_PER_DAY = 86400000;
const MONTH_INDEX = new Map(MONTH_NAMES.map((name, i) => [name.toLowerCase(), i]));

const DMY_RE = /^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/;
const DMY2_RE = /^(\d{1,2})-([A-Za-z]{3})-(\d{2})$/;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})(?:$|[T\s])/;

function pad2(n) {
  return String(n).padStart(2, '0');
}

function toInt(value) {
  const n = Number(value);
  return Number.isInteger(n) ? n : NaN;
}

function utcOf(c) {
  const d = new Date(0);
  d.setUTCFullYear(c.y, c.m0, c.d);
  d.setUTCHours(0, 0, 0, 0);
  return d.getTime();
}

/** Month name (3 letters, any case) -> 0..11, or -1. */
export function monthIndex(name) {
  if (name == null) return -1;
  const idx = MONTH_INDEX.get(String(name).trim().toLowerCase());
  return idx === undefined ? -1 : idx;
}

/** True when { y, m0, d } is a real calendar date (handles leap years). */
export function isValidCivil(c) {
  if (!c || typeof c !== 'object') return false;
  const y = c.y;
  const m0 = c.m0;
  const d = c.d;
  if (!Number.isInteger(y) || !Number.isInteger(m0) || !Number.isInteger(d)) return false;
  if (y < 1 || y > 9999) return false;
  if (m0 < 0 || m0 > 11) return false;
  if (d < 1 || d > 31) return false;

  const probe = new Date(0);
  probe.setUTCFullYear(y, m0, d);
  probe.setUTCHours(0, 0, 0, 0);
  return probe.getUTCFullYear() === y
    && probe.getUTCMonth() === m0
    && probe.getUTCDate() === d;
}

/** Construct a civil date; throws on invalid input (fail fast). */
export function civil(y, m0, d) {
  const c = { y: toInt(y), m0: toInt(m0), d: toInt(d) };
  if (!isValidCivil(c)) {
    throw new RangeError(`Invalid civil date: ${y}-${m0}-${d}`);
  }
  return c;
}

/** Civil date -> "YYYY-MM-DD". */
export function toISO(c) {
  if (!isValidCivil(c)) throw new RangeError('toISO() received an invalid civil date');
  return `${String(c.y).padStart(4, '0')}-${pad2(c.m0 + 1)}-${pad2(c.d)}`;
}

/** Civil date -> "dd-MMM-yyyy". */
export function toDMY(c) {
  if (!isValidCivil(c)) throw new RangeError('toDMY() received an invalid civil date');
  return `${pad2(c.d)}-${MONTH_NAMES[c.m0]}-${c.y}`;
}

/**
 * Parse an ISO date or ISO datetime. The date part is taken as-is
 * (no timezone conversion), which matches how the legacy app handles
 * stored ISO timestamps via UTC getters.
 */
export function parseISO(value) {
  if (value == null || value === '') return null;
  const m = String(value).trim().match(ISO_DATE_RE);
  if (!m) return null;
  const c = { y: Number(m[1]), m0: Number(m[2]) - 1, d: Number(m[3]) };
  return isValidCivil(c) ? c : null;
}

/**
 * Parse a legacy "dd-MMM-yyyy" or "dd-MMM-yy" string, an ISO date /
 * datetime, a civil object, or a real Date object.
 * Returns null instead of guessing.
 */
export function parseDMY(value) {
  if (value == null || value === '') return null;

  if (typeof value === 'object' && typeof value.getTime === 'function') {
    if (Number.isNaN(value.getTime())) return null;
    const c = { y: value.getFullYear(), m0: value.getMonth(), d: value.getDate() };
    return isValidCivil(c) ? c : null;
  }

  if (typeof value === 'object' && Number.isInteger(value.y)) {
    return isValidCivil(value) ? { y: value.y, m0: value.m0, d: value.d } : null;
  }

  const s = String(value).trim();

  let m = s.match(DMY_RE);
  if (m) {
    const c = { y: Number(m[3]), m0: monthIndex(m[2]), d: Number(m[1]) };
    return isValidCivil(c) ? c : null;
  }

  m = s.match(DMY2_RE);
  if (m) {
    // Legacy behaviour: two-digit years are always 2000+.
    const c = { y: 2000 + Number(m[3]), m0: monthIndex(m[2]), d: Number(m[1]) };
    return isValidCivil(c) ? c : null;
  }

  return parseISO(s);
}

/** "YYYY-MM-DD" (or ISO datetime) -> "dd-MMM-yyyy"; '' when invalid. */
export function isoToDMY(value) {
  const c = parseISO(value);
  return c ? toDMY(c) : '';
}

/** "dd-MMM-yyyy" (or "dd-MMM-yy") -> "YYYY-MM-DD"; '' when invalid. */
export function dmyToISO(value) {
  const c = parseDMY(value);
  return c ? toISO(c) : '';
}

/** Normalize any accepted legacy date value to "dd-MMM-yyyy"; '' when invalid. */
export function normalizeDMY(value) {
  const c = parseDMY(value);
  return c ? toDMY(c) : '';
}

/**
 * "Today" as a civil date in the given IANA zone.
 * Uses Intl, so it is DST-safe and does not depend on the host zone.
 */
export function todayCivil(timeZone = 'UTC', now = new Date()) {
  if (Number.isNaN(now.getTime())) throw new RangeError('todayCivil() received an invalid Date');
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(now);

    const get = (type) => {
      const part = parts.find((p) => p.type === type);
      return part ? Number(part.value) : NaN;
    };

    const c = { y: get('year'), m0: get('month') - 1, d: get('day') };
    return isValidCivil(c) ? c : null;
  } catch (_) {
    // Unknown zone / very old runtime: fall back to the host zone.
    const c = { y: now.getFullYear(), m0: now.getMonth(), d: now.getDate() };
    return isValidCivil(c) ? c : null;
  }
}

export function todayISO(timeZone = 'UTC', now = new Date()) {
  const c = todayCivil(timeZone, now);
  return c ? toISO(c) : '';
}

export function todayDMY(timeZone = 'UTC', now = new Date()) {
  const c = todayCivil(timeZone, now);
  return c ? toDMY(c) : '';
}

/** Add (or subtract) whole days, crossing months/years safely. */
export function addDays(c, days) {
  if (!isValidCivil(c)) throw new RangeError('addDays() received an invalid civil date');
  const n = Math.trunc(Number(days));
  if (!Number.isFinite(n)) throw new RangeError('addDays() received a non-numeric offset');
  const d = new Date(utcOf(c) + n * MS_PER_DAY);
  return { y: d.getUTCFullYear(), m0: d.getUTCMonth(), d: d.getUTCDate() };
}

/** Whole days from a to b (b - a). */
export function diffDays(a, b) {
  return Math.round((utcOf(b) - utcOf(a)) / MS_PER_DAY);
}

/** 0 = Sunday ... 6 = Saturday (civil, timezone-free). */
export function dayOfWeek(c) {
  return new Date(utcOf(c)).getUTCDay();
}

/**
 * LEGACY Week A/B number. Kept identical to Code.js
 * `getWeekNumberForDate()` so existing alternate-day rules do not
 * change meaning. Do not "fix" without a data migration.
 */
export function legacyWeekNumber(c) {
  const jan1 = utcOf({ y: c.y, m0: 0, d: 1 });
  const past = (utcOf(c) - jan1) / MS_PER_DAY;
  const firstDow = new Date(jan1).getUTCDay();
  return Math.ceil((past + firstDow + 1) / 7);
}

/** True when the legacy rule treats the date as "Week A". */
export function isLegacyWeekA(c) {
  return legacyWeekNumber(c) % 2 === 0;
}

/** Standard ISO-8601 week number (1..53). Use this in new product code. */
export function isoWeekNumber(c) {
  const d = new Date(utcOf(c));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(0);
  yearStart.setUTCFullYear(d.getUTCFullYear(), 0, 1);
  yearStart.setUTCHours(0, 0, 0, 0);
  return Math.ceil(((d.getTime() - yearStart.getTime()) / MS_PER_DAY + 1) / 7);
}

/** -1 / 0 / 1 comparison. */
export function compareCivil(a, b) {
  return Math.sign(utcOf(a) - utcOf(b));
}

/** True when both values resolve to the same calendar date. */
export function isSameCivil(a, b) {
  return utcOf(a) === utcOf(b);
}

/**
 * Parse a clock time. Accepts "9", "09:15", "9.15", "5:30 PM",
 * "12:00 AM". Returns { h, m } or null.
 */
export function parseClock(value) {
  if (value == null || value === '') return null;
  if (typeof value === 'number') return parseDotTime(value);

  const m = String(value).trim().match(/^(\d{1,2})(?:[:.](\d{1,2}))?\s*([AaPp][Mm])?$/);
  if (!m) return null;

  let h = Number(m[1]);
  const mi = m[2] === undefined ? 0 : Number(m[2]);
  const ap = (m[3] || '').toUpperCase();

  if (!Number.isInteger(h) || !Number.isInteger(mi)) return null;
  if (mi < 0 || mi > 59) return null;

  if (ap) {
    if (h < 1 || h > 12) return null;
    if (ap === 'AM' && h === 12) h = 0;
    if (ap === 'PM' && h !== 12) h += 12;
  } else if (h < 0 || h > 23) {
    return null;
  }

  return { h, m: mi };
}

/**
 * Parse a planned-time range like "05:30 – 06:15", "5.30 AM - 6.15 AM",
 * or "22:00-23:30". Returns { start, end } or null.
 */
export function parseTimeRange(range) {
  if (range == null || range === '') return null;
  const parts = String(range).split(/[–—\-]/).map((x) => x.trim()).filter(Boolean);
  if (parts.length < 2) return null;
  const start = parseClock(parts[0]);
  const end = parseClock(parts[1]);
  if (!start || !end) return null;
  return { start, end };
}

/**
 * Parse the legacy dot-time ("09.15") or a Sheets time fraction
 * (0.375 = 09:00). Also accepts "09:15" via parseClock().
 */
export function parseDotTime(value) {
  if (value == null || value === '') return null;

  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    // Sheets stores time as a fraction of a day.
    const total = Math.round(value * 24 * 60);
    if (total < 0 || total >= 24 * 60) return null;
    return { h: Math.floor(total / 60), m: total % 60 };
  }

  const s = String(value).trim();
  const m = s.match(/^(\d{1,2})\.(\d{1,2})$/);
  if (!m) return parseClock(s);

  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (!Number.isInteger(h) || !Number.isInteger(mi)) return null;
  if (h < 0 || h > 23 || mi < 0 || mi > 59) return null;
  return { h, m: mi };
}

/** { h, m } or (h, m) -> "HH.mm". */
export function formatDotTime(h, m) {
  const t = typeof h === 'object' && h !== null ? h : { h, m };
  if (!Number.isInteger(t.h) || !Number.isInteger(t.m)) return '';
  if (t.h < 0 || t.h > 23 || t.m < 0 || t.m > 59) return '';
  return `${pad2(t.h)}.${pad2(t.m)}`;
}

/** Minutes since midnight -> "HH:mm"; null when out of range. */
export function minutesToHHMM(minutes) {
  const n = Number(minutes);
  if (!Number.isInteger(n) || n < 0 || n >= 24 * 60) return null;
  return `${pad2(Math.floor(n / 60))}:${pad2(n % 60)}`;
}

/** "HH:mm" / "H.mm" -> minutes since midnight; null when invalid. */
export function hhmmToMinutes(value) {
  const t = parseDotTime(value);
  return t ? t.h * 60 + t.m : null;
}

/** { h, m } or (h, m) -> "h.mm AM/PM" (legacy display style). */
export function formatTime12(h, m) {
  const t = typeof h === 'object' && h !== null ? h : { h, m };
  if (!Number.isInteger(t.h) || !Number.isInteger(t.m)) return '';
  if (t.h < 0 || t.h > 23 || t.m < 0 || t.m > 59) return '';
  const ap = t.h >= 12 ? 'PM' : 'AM';
  const h12 = t.h % 12 === 0 ? 12 : t.h % 12;
  return `${h12}.${pad2(t.m)} ${ap}`;
}

/** True when the value looks like a legacy "dd-MMM-yyyy" date. */
export function isDMY(value) {
  return typeof value === 'string' && DMY_RE.test(value.trim());
}

/** True when the value looks like an ISO date or datetime. */
export function isISO(value) {
  return parseISO(value) !== null;
}
