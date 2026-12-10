/**
 * Completion maths.
 * Matches the legacy percentages exactly: `Math.round(yes / total * 100)`
 * with blanks excluded from the denominator.
 */

export const STATUSES = Object.freeze(['YES', 'NO', 'PARTIAL']);

/** Count one day's statuses. `statuses` may be entries or raw strings. */
export function completionFromStatuses(statuses) {
  let yes = 0;
  let no = 0;
  let partial = 0;

  for (const raw of statuses || []) {
    const status = typeof raw === 'string' ? raw : raw && raw.status;
    const value = String(status || '').trim().toUpperCase();
    if (value === 'YES') yes++;
    else if (value === 'NO') no++;
    else if (value === 'PARTIAL') partial++;
  }

  const total = yes + no + partial;
  return { yes, no, partial, total, pct: total > 0 ? Math.round((yes / total) * 100) : 0 };
}

export function completionFromEntries(entries) {
  return completionFromStatuses(entries);
}

/**
 * Aggregate by head ("Morning", "Work", ...) using the task catalogue.
 * Entries for unknown tasks are grouped under '' so nothing is lost.
 */
export function completionByHead(entries, taskById) {
  const byHead = {};
  const lookup = taskById instanceof Map ? taskById : new Map(Object.entries(taskById || {}));

  for (const entry of entries || []) {
    const task = lookup.get(entry.task_id) || null;
    const head = (task && task.head) || '';
    if (!byHead[head]) byHead[head] = { yes: 0, no: 0, partial: 0, total: 0 };

    const status = String(entry.status || '').trim().toUpperCase();
    if (status === 'YES') byHead[head].yes++;
    else if (status === 'NO') byHead[head].no++;
    else if (status === 'PARTIAL') byHead[head].partial++;
  }

  for (const head of Object.keys(byHead)) {
    const value = byHead[head];
    value.total = value.yes + value.no + value.partial;
    value.pct = value.total > 0 ? Math.round((value.yes / value.total) * 100) : 0;
  }

  return byHead;
}
