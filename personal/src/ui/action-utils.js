/**
 * Helpers shared by the action controllers.
 * ═══════════════════════════════════════════════════════════════════
 * Setting values are JSON in the settings table; these read them
 * defensively.
 */

/** JSON setting or the fallback. */
export function settingJSON(repo, key, fallback) {
  try {
    const raw = typeof repo.setting === 'function' ? repo.setting(key, '') : '';
    return raw ? JSON.parse(raw) : fallback;
  } catch (_) {
    return fallback;
  }
}

/** Report names: the managed list, or whatever the work days already use. */
export function currentReports(repo) {
  const stored = settingJSON(repo, 'work.reports', null);
  if (Array.isArray(stored)) return stored.slice();

  return [...new Set(
    (typeof repo.workDays === 'function' ? repo.workDays() : [])
      .flatMap((row) => [row.planned_report, row.actual_report])
      .filter(Boolean)
  )];
}
