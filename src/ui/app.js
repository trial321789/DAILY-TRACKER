/**
 * Browser entry for the Phase 2 UI preview.
 * ═══════════════════════════════════════════════════════════════════
 * Runs the new UI against the test fixture through the demo repository
 * (no SQLite driver in the browser yet). The same view models will run
 * against `createRepository()` once the driver is wired.
 *
 * Serve the repo root and open /src/ui/:
 *   node tools/serve.mjs
 *   http://localhost:8787/src/ui/
 */

import { createStore } from './store.js';
import { parseRoute, toHash, sameRoute } from './router.js';
import { buildRouteView } from './view-model.js';
import { renderApp } from './render.js';
import { importBundle } from '../data/importers.js';
import { createDemoRepository } from './demo-repository.js';
import { nextStatus } from './format.js';
import { todayISO } from '../core/datetime.js';

const root = document.getElementById('app');
const store = createStore({
  route: parseRoute(window.location.hash),
  repo: null,
  ready: false,
  revision: 0
});

function defaultDate(tables) {
  const today = todayISO();
  const dates = new Set((tables.tracker_entries || []).map((entry) => entry.date));
  if (dates.has(today)) return today;
  const sorted = [...dates].sort();
  return sorted.length ? sorted[sorted.length - 1] : today;
}

async function boot() {
  const url = new URL('../../tests/fixtures/export-sample.json', import.meta.url);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load demo data: ${response.status}`);

  const bundle = await response.json();
  const imported = importBundle(bundle, { now: new Date().toISOString() });
  const repo = createDemoRepository(imported.tables);

  const route = store.get().route;
  if (!route.date) route.date = defaultDate(imported.tables);
  window.location.replace(toHash(route));

  store.set({ repo, ready: true, route });
}

function render(state) {
  if (!state.ready) return;
  const routeView = buildRouteView(state.repo, state.route);
  root.innerHTML = renderApp(routeView, state.route);
}

function navigate(patch) {
  const route = { ...store.get().route, ...patch };
  if (sameRoute(route, store.get().route)) return;
  window.location.hash = toHash(route);
}

store.subscribe(render);

window.addEventListener('hashchange', () => {
  store.set({ route: parseRoute(window.location.hash) });
});

root.addEventListener('click', (event) => {
  const target = event.target.closest('[data-action]');
  if (!target) return;

  const action = target.dataset.action;

  if (action === 'switch-tab') {
    navigate({ tab: target.dataset.tab });
    return;
  }

  if (action === 'cycle-status') {
    const { task, date, status } = target.dataset;
    const next = nextStatus(status);
    store.get().repo.saveEntry(date, task, { status: next });
    store.set({ revision: store.get().revision + 1 });
  }
});

root.addEventListener('change', (event) => {
  const target = event.target;
  if (target.dataset.action === 'change-date' && target.value) {
    navigate({ date: target.value });
  }
});

boot().catch((error) => {
  console.error(error);
  root.innerHTML = `<p class="empty">Could not start the preview: ${error.message}</p>`;
});
