/**
 * Notes domain rules.
 * ═══════════════════════════════════════════════════════════════════
 * The legacy sheet stored a category as newline-separated text where a
 * leading glyph encoded the item status. v1 stores one row per item; this
 * module is the only place that knows the wire format.
 *
 * Wire format (legacy, must round-trip):
 *   "✓ done item"
 *   "✕ pending item"
 *   "⊘ ignored item"
 *   "plain item"          -> neutral
 */

export const NOTE_STATUSES = Object.freeze(['done', 'pending', 'ignored', '']);

const PREFIX_TO_STATUS = Object.freeze([
  ['✓ ', 'done'],
  ['✕ ', 'pending'],
  ['⊘ ', 'ignored']
]);

const STATUS_TO_PREFIX = Object.freeze({
  done: '✓ ',
  pending: '✕ ',
  ignored: '⊘ ',
  '': ''
});

/**
 * Parse one category cell into items.
 * Unknown prefixes are kept as part of the text; nothing is discarded.
 */
export function parseNoteCell(cellValue) {
  const items = [];
  if (cellValue === null || cellValue === undefined || cellValue === '') return items;

  String(cellValue)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .forEach((line) => {
      let status = '';
      let body = line;
      for (const [prefix, value] of PREFIX_TO_STATUS) {
        if (line.startsWith(prefix)) {
          status = value;
          body = line.slice(prefix.length);
          break;
        }
      }
      items.push({ text: body.trim(), status });
    });

  return items;
}

/** Serialize items back to the legacy newline/prefix format. */
export function serializeNoteItems(items) {
  if (!Array.isArray(items)) return '';
  return items
    .filter((item) => item && String(item.text || '').trim() !== '')
    .map((item) => `${STATUS_TO_PREFIX[item.status] || ''}${String(item.text).trim()}`)
    .join('\n');
}

/**
 * Progress for the notes header, matching the current UI:
 * ignored and empty items are excluded from the denominator.
 */
export function noteProgress(items) {
  const usable = (items || []).filter(
    (item) => item && item.status !== 'ignored' && String(item.text || '').trim() !== ''
  );
  const done = usable.filter((item) => item.status === 'done').length;
  return {
    total: usable.length,
    done,
    pct: usable.length ? Math.round((done / usable.length) * 100) : 0
  };
}
