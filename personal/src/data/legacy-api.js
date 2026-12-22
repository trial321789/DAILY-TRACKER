/**
 * Client for the existing Apps Script backend.
 * ═══════════════════════════════════════════════════════════════════
 * Lets the new UI run on the author's real data during the transition,
 * before any SQLite driver is wired in. It is a thin transport only:
 * `legacy-repository.js` maps the legacy payloads to the repository
 * interface the views use.
 *
 * Transport rules (see docs/API-CONTRACT.md):
 *   - POST JSON as text/plain to avoid a CORS preflight
 *   - body is { action, date: "dd-MMM-yyyy", data }
 *   - Apps Script always answers HTTP 200; failures are
 *     { status: "error", message } in the body
 *   - a non-JSON body means the deployment returned an HTML error page
 */

import { isoToDMY } from '../core/datetime.js';

export function createLegacyApi({ url, fetchImpl = globalThis.fetch } = {}) {
  if (!url) throw new Error('createLegacyApi needs a url');

  async function post(action, { date = '', data = {} } = {}) {
    if (!action) throw new Error('post() needs an action');

    const response = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action,
        date: date ? isoToDMY(date) : '',
        data: data || {}
      })
    });

    if (!response.ok) throw new Error(`HTTP ${response.status} from ${action}`);

    const text = await response.text();
    let body;
    try {
      body = JSON.parse(text);
    } catch (_) {
      throw new Error(
        `Apps Script returned a non-JSON response for "${action}" ` +
        `(check the deployment is a Web App with access): ${text.slice(0, 120)}`
      );
    }

    if (body && body.status === 'error') {
      throw new Error(body.message || `API error in ${action}`);
    }
    return body;
  }

  const call = (action, date, data) => post(action, { date, data });

  return {
    post,

    load: (date) => call('load', date),
    saveTracker: (date, submissions) => call('save-tracker', date, { submissions }),
    saveHealthHabits: (date, payload) => call('save-health-habits', date, payload),
    saveNotes: (date, notes) => call('save-notes', date, { notes }),
    saveFood: (date, entries) => call('save-food', date, { entries }),
    saveCalendarItems: (date, items) => call('save-calendar-items', date, { items }),

    abandonDay: (date, reason) => call('abandon-day', date, { reason }),
    unabandonDay: (date) => call('unabandon-day', date, {}),

    streakLoad: (date) => call('streak-load', date, {}),
    streakToggle: (date, force) => call('streak-toggle', date, force ? { force } : {}),

    countdownLoad: (date) => call('countdown-load', date, {}),
    countdownSave: (date, data) => call('countdown-save', date, data),
    countdownDelete: (date, id) => call('countdown-delete', date, { id }),
    countdownStatus: (date, id, status) => call('countdown-status', date, { id, status }),
    aimLoad: (date) => call('aim-load', date, {}),
    aimSave: (date, data) => call('aim-save', date, data),
    aimDelete: (date, id) => call('aim-delete', date, { id }),
    aimEntryAdd: (date, data) => call('aim-entry-add', date, data),
    aimEntryDelete: (date, id) => call('aim-entry-delete', date, { id }),
    timeSkipsLoad: (date) => call('time-skips-load', date, {}),
    workPlanLoad: (date, year, month) => call('work-plan-load', date, { year, month }),
    dashboard: (date, period = 'today') => call('dashboard', date, { period })
  };
}
