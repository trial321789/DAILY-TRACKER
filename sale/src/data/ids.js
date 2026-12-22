/**
 * Deterministic identifiers.
 * ═══════════════════════════════════════════════════════════════════
 * Migration must be idempotent: running it twice must produce the same
 * ids so INSERT OR REPLACE updates rather than duplicates. Legacy ids
 * (calendar items, countdowns, aims, aim entries) are preserved verbatim
 * because they are referenced by Google Calendar events.
 */

/** Legacy task id: lowercase, spaces -> dashes. Kept byte-compatible. */
export function slugifyArea(area) {
  return String(area || '').trim().toLowerCase().replace(/\s+/g, '-');
}

/**
 * Return a slug that is not already used. Two task names that differ only
 * in spacing/punctuation would otherwise collide.
 */
export function uniqueSlug(base, used) {
  const root = base || 'task';
  if (!used.has(root)) {
    used.add(root);
    return root;
  }
  let n = 2;
  while (used.has(`${root}-${n}`)) n++;
  const next = `${root}-${n}`;
  used.add(next);
  return next;
}

/** Make one component safe inside a composite id. */
export function part(value) {
  return String(value == null ? '' : value)
    .trim()
    .replace(/[^A-Za-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');
}

/** Join parts into a readable, deterministic id. */
export function makeId(prefix, ...parts) {
  const body = parts.map(part).filter(Boolean).join('_');
  return body ? `${prefix}_${body}` : prefix;
}

/** tr_<task>_<date> */
export function trackerEntryId(taskId, isoDate) {
  return makeId('tr', taskId, isoDate);
}

/** nt_<date>_<category>_<position> */
export function noteItemId(isoDate, category, position) {
  return makeId('nt', isoDate, category, position);
}

/** he_<timestamp>_<type>_<occurrence> — stable across re-imports. */
export function healthEventId(at, type, occurrence = 0) {
  return makeId('he', at || 'unknown', type || 'event', occurrence);
}

/** fe_<date>_<position> */
export function foodEntryId(isoDate, position) {
  return makeId('fe', isoDate, position);
}

/** wd_<date> */
export function workDayId(isoDate) {
  return makeId('wd', isoDate);
}
