/**
 * Time cascades.
 * ═══════════════════════════════════════════════════════════════════
 * When an event is added or moved, the events after it shift forward
 * instead of overlapping it. Pure: callers pass minutes since
 * midnight and get the shift per id back.
 *
 *   const shifts = cascadeAfter([
 *     { id: 'a', start: 9 * 60, end: 10 * 60 },
 *     { id: 'b', start: 9 * 60 + 30, end: 10 * 60 + 30 }
 *   ], 'a');
 *   shifts.get('b'); // 30 -> b now starts at 10:00
 */

/**
 * Shifts for every item after `anchorId` that would start before the
 * previous one ends. Items not in the result keep their time.
 * `minimumGap` leaves extra minutes between events.
 */
export function cascadeAfter(items, anchorId, minimumGap = 0) {
  const sorted = items.slice().sort((a, b) => a.start - b.start || a.id.localeCompare(b.id));
  const index = sorted.findIndex((item) => item.id === anchorId);
  if (index < 0) return new Map();

  const shifts = new Map();
  let cursor = sorted[index].end + minimumGap;

  for (const item of sorted.slice(index + 1)) {
    const duration = Math.max(0, item.end - item.start);
    let start = item.start;
    const delta = cursor - start;
    if (delta > 0) {
      shifts.set(item.id, delta);
      start += delta;
    }
    cursor = Math.max(cursor, start + duration);
  }

  return shifts;
}
