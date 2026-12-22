/**
 * Calorie burn rules.
 * ═══════════════════════════════════════════════════════════════════
 * Two independent sources, both rounded to whole calories:
 *   - workout burn: sum of MASTER DATA column F for tasks marked YES
 *   - watch burn:   steps x 0.04 (cycling/skipping intentionally disabled)
 */

export const STEPS_BURN_PER_STEP = 0.04;

export function watchBurn(steps) {
  return Math.round((Number(steps) || 0) * STEPS_BURN_PER_STEP);
}

/**
 * @param {Array<{task_id:string,status:string}>} entries
 * @param {Map<string,{burn_calories:number}>|Record<string,{burn_calories:number}>} tasksById
 */
export function workoutBurn(entries, tasksById) {
  const lookup = tasksById instanceof Map ? tasksById : new Map(Object.entries(tasksById || {}));
  let total = 0;

  for (const entry of entries || []) {
    if (String(entry.status || '').trim().toUpperCase() !== 'YES') continue;
    const task = lookup.get(entry.task_id);
    if (!task) continue;
    total += Number(task.burn_calories) || 0;
  }

  return Math.round(total);
}
