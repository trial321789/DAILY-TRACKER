/**
 * Hash router.
 * ═══════════════════════════════════════════════════════════════════
 * Routes are `#<tab>` or `#<tab>/<YYYY-MM-DD>`:
 *
 *   #routine
 *   #routine/2026-12-10
 *   #dashboard/2026-12-10
 *
 * Parsing is pure so it is tested without a browser.
 */

import { isISO } from '../core/datetime.js';

export const TABS = Object.freeze([
  'dashboard',
  'routine',
  'health',
  'workout',
  'food',
  'notes',
  'rem',
  'countdown',
  'transform',
  'work',
  'master'
]);

export const DEFAULT_TAB = 'dashboard';

/** Parse a location hash into `{ tab, date }`. Unknown tabs fall back. */
export function parseRoute(hash = '') {
  const raw = String(hash).replace(/^#/, '').trim();
  const [tabPart, datePart] = raw.split('/');
  const tab = TABS.includes(tabPart) ? tabPart : DEFAULT_TAB;
  const date = isISO(datePart || '') ? datePart : '';
  return { tab, date };
}

/** Build a hash from a route. Empty fields are omitted. */
export function toHash({ tab = DEFAULT_TAB, date = '' } = {}) {
  const safeTab = TABS.includes(tab) ? tab : DEFAULT_TAB;
  return `#${safeTab}${date ? `/${date}` : ''}`;
}

/** Same route? Used to avoid redundant renders on hashchange. */
export function sameRoute(a, b) {
  return a.tab === b.tab && (a.date || '') === (b.date || '');
}
