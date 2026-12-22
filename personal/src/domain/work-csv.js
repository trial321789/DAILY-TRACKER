/**
 * Work-plan CSV (Excel) format.
 * ═══════════════════════════════════════════════════════════════════
 * `buildWorkMonthCsv(month)` writes a template with the date and day
 * of every day in the month; the user fills it in Excel and uploads it
 * back. `parseWorkCsv(text)` reads it, ignoring empty rows.
 *
 * Pure and tested (no DOM, no files).
 */

import { dayOfWeek } from '../core/datetime.js';

const DAY_NAMES = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

export const WORK_CSV_HEADERS = Object.freeze([
  'Date', 'Day', 'Planned report', 'Planned occurrence',
  'Actual report', 'Actual occurrence', 'Additional report', 'Notes'
]);

function csvCell(value) {
  const text = String(value == null ? '' : value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** One row per day of `month` ("2027-01"), date and day pre-filled. */
export function buildWorkMonthCsv(month) {
  const match = String(month || '').match(/^(\d{4})-(\d{2})$/);
  if (!match) return '';

  const year = Number(match[1]);
  const month0 = Number(match[2]) - 1;
  const total = new Date(year, month0 + 1, 0).getDate();

  const lines = [WORK_CSV_HEADERS.map(csvCell).join(',')];
  for (let day = 1; day <= total; day++) {
    const date = `${match[1]}-${match[2]}-${String(day).padStart(2, '0')}`;
    const dayName = DAY_NAMES[dayOfWeek({ y: year, m0: month0, d: day })];
    lines.push([date, dayName, '', '', '', '', '', ''].map(csvCell).join(','));
  }
  return lines.join('\r\n');
}

/** Split CSV text into rows of cells (quotes and embedded newlines handled). */
function csvRows(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;

  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          cell += '"';
          index++;
        } else {
          quoted = false;
        }
      } else {
        cell += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      row.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[index + 1] === '\n') index++;
      row.push(cell);
      cell = '';
      if (row.some((value) => value !== '')) rows.push(row);
      row = [];
    } else {
      cell += char;
    }
  }

  row.push(cell);
  if (row.some((value) => value !== '')) rows.push(row);
  return rows;
}

/**
 * Read an uploaded plan: [{ date, planned_report, ... }] for every row
 * with a valid date and at least one filled field.
 */
export function parseWorkCsv(text) {
  const rows = csvRows(String(text || ''));
  if (!rows.length) return [];

  const header = rows[0].map((cell) => cell.trim().toLowerCase());
  const column = (name) => header.indexOf(name.toLowerCase());

  const dateColumn = column('Date');
  if (dateColumn < 0) return [];

  const columns = {
    planned_report: column('Planned report'),
    planned_occurrence: column('Planned occurrence'),
    actual_report: column('Actual report'),
    actual_occurrence: column('Actual occurrence'),
    additional_report: column('Additional report'),
    notes: column('Notes')
  };

  const entries = [];
  for (const row of rows.slice(1)) {
    const date = String(row[dateColumn] || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;

    const entry = { date };
    let filled = false;
    for (const [key, index] of Object.entries(columns)) {
      if (index < 0) continue;
      const value = String(row[index] || '').trim();
      if (!value) continue;
      entry[key] = value;
      filled = true;
    }
    if (filled) entries.push(entry);
  }
  return entries;
}
