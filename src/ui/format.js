/**
 * Display formatting for the new UI.
 * Pure functions only, so they are testable in Node and reusable by any
 * component. Dates go through src/core/datetime.js, never `new Date()`.
 */

import { parseISO, dayOfWeek, MONTH_NAMES } from '../core/datetime.js';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const STATUS_GLYPH = Object.freeze({
  YES: '✓',
  NO: '✕',
  PARTIAL: '◐',
  '': '·'
});

const STATUS_LABEL = Object.freeze({
  YES: 'Done',
  NO: 'Missed',
  PARTIAL: 'Partial',
  '': 'Not set'
});

/** "2026-12-10" -> "Thu, 10 Dec 2026"; '' when invalid. */
export function dateLabel(iso) {
  if (!iso) return '';
  const c = parseISO(iso);
  if (!c) return '';
  return `${DAY_NAMES[dayOfWeek(c)]}, ${c.d} ${MONTH_NAMES[c.m0]} ${c.y}`;
}

/** "2026-12-10" -> "Thu" (used in compact rows). */
export function dayShort(iso) {
  const c = parseISO(iso);
  return c ? DAY_NAMES[dayOfWeek(c)] : '';
}

export function statusGlyph(status) {
  const key = String(status || '').toUpperCase();
  return STATUS_GLYPH[key] ?? '·';
}

export function statusLabel(status) {
  const key = String(status || '').toUpperCase();
  return STATUS_LABEL[key] ?? key;
}

/** Next status when a status button is tapped: '' -> YES -> NO -> PARTIAL -> ''. */
export function nextStatus(status) {
  const key = String(status || '').toUpperCase();
  if (key === 'YES') return 'NO';
  if (key === 'NO') return 'PARTIAL';
  if (key === 'PARTIAL') return '';
  return 'YES';
}

/** Note statuses cycle like the legacy prefixes: '' -> done -> pending -> ignored -> ''. */
export function nextNoteStatus(status) {
  const key = String(status || '');
  if (key === 'done') return 'pending';
  if (key === 'pending') return 'ignored';
  if (key === 'ignored') return '';
  return 'done';
}

/** Percentage as an integer, 0 when the denominator is empty. */
export function pct(part, total) {
  const p = Number(part) || 0;
  const t = Number(total) || 0;
  return t > 0 ? Math.round((p / t) * 100) : 0;
}

/** "🥤 3 / 27" */
export function counter(label, value, target) {
  return `${label} ${Number(value) || 0} / ${Number(target) || 0}`;
}

/** "3 / 4 · 75%" */
export function progressText(completion) {
  const c = completion || {};
  return `${c.yes || 0} / ${c.total || 0} · ${c.pct || 0}%`;
}

/** "🔥 ON TRACK" -> "ON TRACK" (the emoji is rendered separately). */
export function stripEmoji(text) {
  return String(text || '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '')
    .trim();
}

/** Calorie number with thousands separators. */
export function calories(value) {
  return Math.round(Number(value) || 0).toLocaleString('en-IN');
}

/** Escape text for safe HTML interpolation. */
export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
