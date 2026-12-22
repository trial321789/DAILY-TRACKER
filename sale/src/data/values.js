/**
 * Value coercion for imported Sheets data.
 * ═══════════════════════════════════════════════════════════════════
 * Everything here is defensive: an export can contain strings, numbers,
 * booleans, null, Date-shaped strings, or Sheets serial numbers. We never
 * throw on a single bad cell; callers record a reject instead.
 */

import { dmyToISO, normalizeDMY, parseDotTime, formatDotTime, toISO } from '../core/datetime.js';

const SHEETS_EPOCH_UTC = Date.UTC(1899, 11, 30); // Google Sheets serial day 0
const MS_PER_DAY = 86400000;

export function isEmpty(v) {
  return v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
}

/** Trimmed string; '' for null/undefined. */
export function text(v) {
  if (isEmpty(v)) return '';
  return String(v).trim();
}

/** Trimmed uppercase string. */
export function upper(v) {
  return text(v).toUpperCase();
}

/** Number with commas/spaces tolerated; fallback when not finite. */
export function num(v, fallback = 0) {
  if (isEmpty(v)) return fallback;
  if (typeof v === 'number') return Number.isFinite(v) ? v : fallback;
  const cleaned = String(v).replace(/[,\s]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
}

export function int(v, fallback = 0) {
  const n = num(v, NaN);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

/** 1 for YES/TRUE/1/x, otherwise 0. */
export function flag(v) {
  if (v === true) return 1;
  if (v === false) return 0;
  const s = upper(v);
  return s === 'YES' || s === 'TRUE' || s === '1' || s === 'X' ? 1 : 0;
}

/** Sheets serial number -> civil date, or null. */
export function fromSheetsSerial(n) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return null;
  if (n < 1 || n > 2958465) return null; // 9999-12-31
  const d = new Date(SHEETS_EPOCH_UTC + Math.floor(n) * MS_PER_DAY);
  if (Number.isNaN(d.getTime())) return null;
  return { y: d.getUTCFullYear(), m0: d.getUTCMonth(), d: d.getUTCDate() };
}

/**
 * Any accepted legacy date -> ISO "YYYY-MM-DD", or '' when unparseable.
 * Accepts dd-MMM-yyyy, dd-MMM-yy, ISO date/datetime, apostrophe-prefixed
 * text, real Dates, and Sheets serial numbers.
 */
export function isoDate(v) {
  if (isEmpty(v)) return '';
  if (typeof v === 'number') {
    const c = fromSheetsSerial(v);
    return c ? toISO(c) : '';
  }
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return '';
    return toISO({ y: v.getFullYear(), m0: v.getMonth(), d: v.getDate() });
  }
  const s = String(v).trim().replace(/^'+/, '');
  return dmyToISO(s);
}

/** Legacy DMY display form, or '' when unparseable. */
export function displayDate(v) {
  if (isEmpty(v)) return '';
  if (typeof v === 'number') {
    const iso = isoDate(v);
    return iso ? normalizeDMY(iso) : '';
  }
  return normalizeDMY(String(v).trim().replace(/^'+/, ''));
}

/** ISO-8601 UTC audit stamp; '' when the value cannot be interpreted. */
export function isoStamp(v) {
  if (isEmpty(v)) return '';
  if (v instanceof Date) {
    return Number.isNaN(v.getTime()) ? '' : v.toISOString();
  }
  if (typeof v === 'number') {
    const c = fromSheetsSerial(v);
    if (!c) return '';
    return new Date(Date.UTC(c.y, c.m0, c.d)).toISOString();
  }
  const s = String(v).trim();

  // Already an ISO timestamp: parse it whole, never truncate to a date.
  if (/^\d{4}-\d{2}-\d{2}T/.test(s)) {
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? '' : d.toISOString();
  }

  // dd-MMM-yyyy / dd-MMM-yy -> midnight UTC on that day
  const iso = dmyToISO(s);
  if (iso) return `${iso}T00:00:00.000Z`;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString();
}

/**
 * Clock time -> canonical "HH:mm".
 * Handles "9.15", "09:15", "5:30 PM", and Sheets day fractions (0.385).
 */
export function clock(v) {
  if (isEmpty(v)) return '';
  const t = parseDotTime(v);
  if (!t) return '';
  return `${String(t.h).padStart(2, '0')}:${String(t.m).padStart(2, '0')}`;
}

/** Clock time in the legacy display style "HH.mm"; '' when invalid. */
export function clockLegacy(v) {
  const t = parseDotTime(v);
  return t ? formatDotTime(t) : '';
}

/**
 * Occurrence columns are free text ("2", "2x", "1 hr"). Numbers are
 * stringified without a trailing ".0" so "2" stays "2".
 */
export function occurrence(v) {
  if (isEmpty(v)) return '';
  if (typeof v === 'number' && Number.isFinite(v)) {
    return Number.isInteger(v) ? String(v) : String(v);
  }
  return String(v).trim();
}

/** True when a whole row has no meaningful content. */
export function isBlankRow(row) {
  if (!Array.isArray(row)) return true;
  return row.every(isEmpty);
}

/** True when the first cell starts with the marker after trimming. */
export function startsWithMarker(value, marker) {
  return String(value || '').trim().startsWith(marker);
}
