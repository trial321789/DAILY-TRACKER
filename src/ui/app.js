/**
 * Browser entry for the Phase 2 UI preview.
 * ═══════════════════════════════════════════════════════════════════
 * Two data sources behind the same repository interface:
 *
 *   - default: the test fixture through `demo-repository` (no backend)
 *   - live:    the existing Apps Script backend through `legacy-api`,
 *              enabled with  ?api=<web-app-url>  (stored in
 *              localStorage as `lifeos.apiUrl`)
 *
 * Serve the repo root and open /src/ui/:
 *   node tools/serve.mjs
 *   http://localhost:8787/src/ui/
 *   http://localhost:8787/src/ui/?api=https://script.google.com/.../exec
 */

import { createStore } from './store.js';
import { parseRoute, toHash, sameRoute } from './router.js';
import { buildRouteView } from './view-model.js';
import { renderApp } from './render.js';
import { importBundle } from '../data/importers.js';
import { createDemoRepository } from './demo-repository.js';
import { createLegacyApi } from '../data/legacy-api.js';
import { createLegacyRepository } from './legacy-repository.js';
import { nextStatus, nextNoteStatus } from './format.js';
import { slotForFood } from '../domain/food.js';
import { todayISO } from '../core/datetime.js';

const root = document.getElementById('app');
const errorBox = document.getElementById('error');

const store = createStore({
  route: parseRoute(window.location.hash),
  repo: null,
  ready: false,
  revision: 0
});

/* ── configuration ───────────────────────────────────────────── */

function resolveApiUrl() {
  const fromQuery = new URLSearchParams(window.location.search).get('api');
  try {
    if (fromQuery) {
      window.localStorage.setItem('lifeos.apiUrl', fromQuery);
      return fromQuery;
    }
    return window.localStorage.getItem('lifeos.apiUrl') || '';
  } catch (_) {
    return fromQuery || '';
  }
}

function showError(error) {
  console.error(error);
  if (!errorBox) return;
  errorBox.textContent = `⚠ ${error.message || error}`;
  errorBox.hidden = false;
}

function clearError() {
  if (!errorBox) return;
  errorBox.hidden = true;
  errorBox.textContent = '';
}

/* ── boot ───────────────────────────────────────────────────── */

function defaultDate(tables) {
  const today = todayISO();
  const dates = new Set((tables.tracker_entries || []).map((entry) => entry.date));
  if (dates.has(today)) return today;
  const sorted = [...dates].sort();
  return sorted.length ? sorted[sorted.length - 1] : today;
}

async function boot() {
  const apiUrl = resolveApiUrl();
  const route = { ...store.get().route };
  let repo;

  if (apiUrl) {
    repo = createLegacyRepository(createLegacyApi({ url: apiUrl }));
    if (!route.date) route.date = todayISO();
    await repo.refresh(route.date);
    await repo.refreshAux();
  } else {
    const url = new URL('../../tests/fixtures/export-sample.json', import.meta.url);
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Could not load demo data: ${response.status}`);

    const bundle = await response.json();
    const imported = importBundle(bundle, { now: new Date().toISOString() });
    repo = createDemoRepository(imported.tables);

    if (!route.date) route.date = defaultDate(imported.tables);
  }

  window.location.replace(toHash(route));
  store.set({ repo, ready: true, route });
}

/* ── render ─────────────────────────────────────────────────── */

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

async function applyRoute(next) {
  const state = store.get();
  if (sameRoute(next, state.route)) return;

  const repo = state.repo;
  if (repo && typeof repo.refresh === 'function') {
    // The legacy adapter caches one date at a time; load the new one
    // before rendering so a date change never shows stale rows.
    try {
      await repo.refresh(next.date || todayISO());
      if (!next.date) next.date = todayISO();
    } catch (error) {
      showError(error);
      return;
    }
  }

  store.set({ route: next });
}

store.subscribe(render);

window.addEventListener('hashchange', () => {
  applyRoute(parseRoute(window.location.hash));
});

root.addEventListener('click', async (event) => {
  const target = event.target.closest('[data-action]');
  if (!target) return;

  const action = target.dataset.action;

  if (action === 'switch-tab') {
    navigate({ tab: target.dataset.tab });
    return;
  }

  if (action === 'cycle-status') {
    const { task, date, status } = target.dataset;
    try {
      clearError();
      await store.get().repo.saveEntry(date, task, { status: nextStatus(status) });
      store.set({ revision: store.get().revision + 1 });
    } catch (error) {
      showError(error);
    }
    return;
  }

  if (action === 'health-inc') {
    const { key, delta } = target.dataset;
    const { repo, route } = store.get();
    const current = repo.health(route.date);
    const next = Math.max(0, (Number(current[key]) || 0) + Number(delta));
    try {
      clearError();
      await repo.saveHealth(route.date, { [key]: next });
      store.set({ revision: store.get().revision + 1 });
    } catch (error) {
      showError(error);
    }
    return;
  }

  if (action === 'clear-abandon') {
    const { repo, route } = store.get();
    try {
      clearError();
      await repo.clearAbandon(route.date);
      store.set({ revision: store.get().revision + 1 });
    } catch (error) {
      showError(error);
    }
    return;
  }

  if (action === 'note-toggle' || action === 'note-delete') {
    const { repo, route } = store.get();
    const { category, position } = target.dataset;
    const items = (repo.notes(route.date)[category] || []).slice();
    const index = Number(position);
    if (!items[index]) return;

    if (action === 'note-toggle') {
      items[index] = { ...items[index], status: nextNoteStatus(items[index].status) };
    } else {
      items.splice(index, 1);
    }

    try {
      clearError();
      await repo.saveNotes(route.date, category, items);
      store.set({ revision: store.get().revision + 1 });
    } catch (error) {
      showError(error);
    }
    return;
  }

  if (action === 'food-delete') {
    const { repo, route } = store.get();
    try {
      clearError();
      await repo.deleteFoodEntry(target.dataset.id);
      store.set({ revision: store.get().revision + 1 });
    } catch (error) {
      showError(error);
    }
    return;
  }

  if (action === 'countdown-delete' || action === 'countdown-status') {
    const { repo } = store.get();
    const { id, status } = target.dataset;
    try {
      clearError();
      if (action === 'countdown-delete') await repo.deleteCountdown(id);
      else await repo.setCountdownStatus(id, status);
      store.set({ revision: store.get().revision + 1 });
    } catch (error) {
      showError(error);
    }
    return;
  }

  if (action === 'calendar-delete') {
    const { repo } = store.get();
    try {
      clearError();
      await repo.deleteCalendarItem(target.dataset.id);
      store.set({ revision: store.get().revision + 1 });
    } catch (error) {
      showError(error);
    }
    return;
  }

  if (action === 'aim-delete' || action === 'aim-entry-delete') {
    const { repo } = store.get();
    try {
      clearError();
      if (action === 'aim-delete') await repo.deleteAim(target.dataset.id);
      else await repo.deleteAimEntry(target.dataset.id);
      store.set({ revision: store.get().revision + 1 });
    } catch (error) {
      showError(error);
    }
  }
});

root.addEventListener('submit', async (event) => {
  const form = event.target;
  if (!form.dataset.form) return;
  event.preventDefault();

  const { repo, route } = store.get();

  if (form.dataset.form === 'abandon') {
    const reason = String(new FormData(form).get('reason') || '').trim();
    if (!reason) return;

    try {
      clearError();
      await repo.abandonDay(route.date, reason);
      store.set({ revision: store.get().revision + 1 });
    } catch (error) {
      showError(error);
    }
    return;
  }

  if (form.dataset.form === 'note-add') {
    const category = form.dataset.category;
    const text = String(new FormData(form).get('text') || '').trim();
    if (!text) return;

    const items = (repo.notes(route.date)[category] || []).slice();
    items.push({ text, status: '' });

    try {
      clearError();
      await repo.saveNotes(route.date, category, items);
      store.set({ revision: store.get().revision + 1 });
    } catch (error) {
      showError(error);
    }
    return;
  }

  if (form.dataset.form === 'food-add') {
    const meal = form.dataset.meal;
    const data = new FormData(form);
    const name = String(data.get('food') || '');
    const qty = Number(data.get('qty')) || 1;
    const food = (repo.foods ? repo.foods() : []).find((item) => item.name === name);
    if (!food) return;

    const slot = slotForFood(food) || 'main';
    const entry = {
      date: route.date,
      meal,
      slot,
      calories: (Number(food.calories) || 0) * qty,
      protein: (Number(food.protein) || 0) * qty
    };
    entry[slot === 'main' ? 'main_food' : slot] = name;
    entry[`${slot}_qty`] = qty;

    try {
      clearError();
      await repo.addFoodEntry(entry);
      store.set({ revision: store.get().revision + 1 });
    } catch (error) {
      showError(error);
    }
    return;
  }

  if (form.dataset.form === 'countdown-save') {
    const data = new FormData(form);
    const input = {
      title: String(data.get('title') || '').trim(),
      deadline: String(data.get('deadline') || ''),
      notes: String(data.get('notes') || '').trim()
    };
    if (!input.title) return;
    if (form.dataset.id) input.id = form.dataset.id;

    try {
      clearError();
      await repo.saveCountdown(input);
      store.set({ revision: store.get().revision + 1 });
    } catch (error) {
      showError(error);
    }
    return;
  }

  if (form.dataset.form === 'calendar-save') {
    const data = new FormData(form);
    const item = {
      type: String(data.get('type') || 'reminder'),
      title: String(data.get('title') || '').trim(),
      date: String(data.get('date') || ''),
      time: String(data.get('time') || ''),
      notes: String(data.get('notes') || '').trim(),
      remind_min: Number(data.get('remind_min')) || 0
    };
    if (!item.title) return;
    if (form.dataset.id) item.id = form.dataset.id;

    try {
      clearError();
      await repo.saveCalendarItem(item);
      store.set({ revision: store.get().revision + 1 });
    } catch (error) {
      showError(error);
    }
    return;
  }

  if (form.dataset.form === 'aim-save') {
    const data = new FormData(form);
    const input = {
      title: String(data.get('title') || '').trim(),
      notes: String(data.get('notes') || '').trim(),
      start_date: String(data.get('start_date') || '')
    };
    if (!input.title) return;
    if (form.dataset.id) input.id = form.dataset.id;

    try {
      clearError();
      await repo.saveAim(input);
      store.set({ revision: store.get().revision + 1 });
    } catch (error) {
      showError(error);
    }
    return;
  }

  if (form.dataset.form === 'aim-entry-add') {
    const data = new FormData(form);
    const entry = {
      aim_id: form.dataset.aim,
      date: String(data.get('date') || ''),
      type: String(data.get('type') || 'step'),
      text: String(data.get('text') || '').trim()
    };
    if (!entry.text) return;

    try {
      clearError();
      await repo.addAimEntry(entry);
      store.set({ revision: store.get().revision + 1 });
    } catch (error) {
      showError(error);
    }
  }
});

root.addEventListener('change', async (event) => {
  const target = event.target;

  if (target.dataset.action === 'change-date' && target.value) {
    navigate({ date: target.value });
    return;
  }

  if (target.dataset.action === 'note-edit') {
    const { repo, route } = store.get();
    const { category, position } = target.dataset;
    const items = (repo.notes(route.date)[category] || []).slice();
    const index = Number(position);
    if (!items[index] || items[index].text === target.value) return;

    items[index] = { ...items[index], text: target.value };

    try {
      clearError();
      // saveNotes drops empty text, so clearing the field deletes the item.
      await repo.saveNotes(route.date, category, items);
      store.set({ revision: store.get().revision + 1 });
    } catch (error) {
      showError(error);
    }
  }
});

boot().catch((error) => {
  console.error(error);
  root.innerHTML = `<p class="empty">Could not start the preview: ${error.message}</p>`;
});
