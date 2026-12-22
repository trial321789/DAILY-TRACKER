/**
 * Browser entry for the new UI.
 * ═══════════════════════════════════════════════════════════════════
 * Three data sources behind the same repository interface:
 *
 *   - Capacitor (native): SQLite is hydrated at boot, the UI runs on the
 *     synchronous memory repository, and writes are flushed back to
 *     SQLite in the background.
 *   - live web: the existing Apps Script backend through `legacy-api`,
 *     enabled with  ?api=<web-app-url>  (stored in localStorage).
 *   - default web: the test fixture through the memory repository.
 *
 * Serve the repo root and open /src/ui/:
 *   node tools/serve.mjs
 *   http://localhost:8787/src/ui/
 *   http://localhost:8787/src/ui/?api=https://script.google.com/.../exec
 */

import { createStore } from './store.js';
import { parseRoute, toHash, sameRoute } from './router.js';
import { buildRouteView, buildRoutineView, buildWorkView, workoutTaskIds, WORKOUT_ID_SETTING } from './view-model.js';
import { registerWorkActions } from './work-actions.js';
import { settingJSON } from './action-utils.js';
import { renderApp, renderOnboarding } from './render.js';
import { TOUR_STEPS, tourStep, spotlightRect } from './tour.js';
import { importBundle } from '../data/importers.js';
import { createMemoryRepository } from '../data/memory-repository.js';
import { createLegacyApi } from '../data/legacy-api.js';
import { createLegacyRepository } from './legacy-repository.js';
import { TABLE_ORDER, TABLE_COLUMNS } from '../data/tables.js';
import { slugifyArea, uniqueSlug } from '../data/ids.js';
import { applySchema, loadTables, createPersistence, isEmptyDatabase } from '../data/capacitor-sqlite.js';
import { syncNotifications, sendTestNotification, sendTestAlarm, notificationActionPatch } from '../notifications.js';
import { runUpdateCheck, downloadAndInstallUpdate, APP_VERSION, APP_FLAVOR } from '../updater.js';
import { startVoiceInput } from '../voice.js';
import { parseVoiceReminder, describeVoiceReminder } from '../domain/voice-input.js';
import { parseCommand } from '../domain/commands.js';
import { stepsAvailable, startSteps, readSteps, resetSteps } from '../steps.js';
import { buildWorkMonthCsv, parseWorkCsv } from '../domain/work-csv.js';
import { buildWorkReportCsv, buildWorkReportPdf } from '../domain/work-report.js';
import { saveTextFile } from '../files.js';
import { buildBackup, parseBackup, encryptBackup, decryptBackup, isEncryptedBackup, BACKUP_FILE } from '../backup.js';
import { normalizeProfile } from '../profile.js';
import {
  nextStatus, nextNoteStatus, formatTimeRange,
  minutesOfTime, parseTimeRange, statusLabel, progressText
} from './format.js';
import { statusIcon } from './icons.js';
import { slotForFood } from '../domain/food.js';
import { cascadeAfter } from '../domain/cascade.js';
import { todayISO, parseISO, toISO } from '../core/datetime.js';

const root = document.getElementById('app');
const errorBox = document.getElementById('error');

function resolveTheme() {
  try {
    return window.localStorage.getItem('lifeos.theme') || 'dark';
  } catch (_) {
    return 'dark';
  }
}

const initialTheme = resolveTheme();
document.documentElement.dataset.theme = initialTheme;

const store = createStore({
  theme: initialTheme,
  permissions: null,
  notifType: resolveNotifType(),
  workView: 'today',
  route: parseRoute(window.location.hash),
  repo: null,
  tables: null,
  persistence: null,
  ready: false,
  revision: 0,
  menuOpen: false,
  notifStatus: null,
  updateStatus: null,
  updateAvailable: null,
  updateDismissed: false,
  updateProgress: null,
  voiceLanguage: 'en-IN',
  voiceStatus: '',
  voiceDraft: null,
  healthEdit: null,
  masterFolder: '',
  planNotice: '',
  page: '',
  botOpen: false,
  botLog: '',
  tourIndex: null,
  restorePrompt: false,
  dashMonth: '',
  profile: null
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

/** Password typed on the Backup page ('' when not set). */
function backupPassword() {
  const input = root.querySelector('#backup-password');
  return input ? String(input.value || '') : '';
}

function clearError() {
  if (!errorBox) return;
  errorBox.hidden = true;
  errorBox.textContent = '';
}

/* ── profile ─────────────────────────────────────────────────── */

function loadProfile(repo) {
  if (!repo || typeof repo.setting !== 'function') return normalizeProfile({ done: true });
  return normalizeProfile({
    name: repo.setting('profile.name', ''),
    accent: repo.setting('profile.accent', ''),
    done: repo.setting('profile.done', '')
  });
}

function saveProfile(repo, profile) {
  if (!repo || typeof repo.setSetting !== 'function') return;
  repo.setSetting('profile.name', profile.name);
  repo.setSetting('profile.accent', profile.accent);
  repo.setSetting('profile.done', profile.done ? '1' : '');
}

/* ── boot ───────────────────────────────────────────────────── */

function isNativePlatform() {
  return Boolean(
    globalThis.Capacitor &&
    typeof globalThis.Capacitor.isNativePlatform === 'function' &&
    globalThis.Capacitor.isNativePlatform()
  );
}

/**
 * The personal data snapshot (Google Sheet export) bundled at build time.
 * It is only used on a first launch, so entries made in the app are never
 * overwritten by a later build.
 */
async function loadSeedBundle() {
  try {
    const response = await fetch(new URL('./seed.json', import.meta.url));
    if (!response.ok) return null;
    return await response.json();
  } catch (_) {
    return null;
  }
}

/**
 * Capacitor path: open SQLite, apply the schema, hydrate every table,
 * then let the synchronous memory repository drive the UI while the
 * persistence queue writes changes back.
 */
async function bootNative() {
  const [
    { CapacitorSQLite, SQLiteConnection },
    { default: schemaSql }
  ] = await Promise.all([
    import('@capacitor-community/sqlite'),
    import('../data/schema.sql')
  ]);

  const sqlite = new SQLiteConnection(CapacitorSQLite);
  const existing = await sqlite.isConnection('lifeos', false);
  const db = existing.result
    ? await sqlite.retrieveConnection('lifeos', false)
    : await sqlite.createConnection('lifeos', false, 'no-encryption', 1, false);
  await db.open();
  await applySchema(db, schemaSql);

  await db.run(
    'INSERT OR REPLACE INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
    [1, 'capacitor-boot', new Date().toISOString()]
  );

  const tables = await loadTables(db, TABLE_ORDER);
  const firstLaunch = isEmptyDatabase(tables);

  if (firstLaunch) {
    const seed = await loadSeedBundle();
    if (seed) {
      const imported = importBundle(seed, { now: new Date().toISOString() });
      for (const table of TABLE_ORDER) tables[table] = imported.tables[table] || [];
    }
  }

  const persistence = createPersistence({
    db,
    tables,
    columns: TABLE_COLUMNS,
    onError: showError
  });
  const repo = createMemoryRepository(tables, { onChange: persistence.onChange });

  // Housekeeping: per-day health slot rows older than 90 days are dead weight.
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - 90);
  const cutoff = `--`;
  const settingsBefore = (tables.settings || []).length;
  tables.settings = (tables.settings || []).filter((row) => {
    const match = /^health\\.slots\\.(\\d{4}-\\d{2}-\\d{2})$/.exec(String(row.key || ''));
    return !match || match[1] >= cutoff;
  });
  if (tables.settings.length !== settingsBefore) persistence.onChange('settings');

  if (firstLaunch) await persistence.flushAll();
  await mergeQuickNotes(repo);
  await applyPendingAlarmAction(repo);
  await persistence.flush();

  return { repo, tables, persistence, firstLaunch };
}

/**
 * Yes/No tapped on the full-screen health alarm is stored natively and
 * applied here on the next launch.
 */
async function applyPendingAlarmAction(repo) {
  try {
    const { registerPlugin } = await import('@capacitor/core');
    const Alarm = registerPlugin('Alarm');
    const { action } = await Alarm.takePendingAction();
    if (!action) return;

    const [type, choice, date] = String(action).split('|');
    if (choice !== 'yes' || !date) return;

    // Mark the slot for the time it is now, not just the next number:
    // at 2:52 PM Yes ticks the 2:40 PM water slot.
    const markSlot = async (key, fallbackInterval) => {
      const slotsKey = `health.slots.${date}`;
      const readJson = (name, fallback) => {
        try {
          const raw = typeof repo.setting === 'function' ? repo.setting(name, '') : '';
          return raw ? JSON.parse(raw) : fallback;
        } catch (_) {
          return fallback;
        }
      };

      const slots = readJson(slotsKey, {});
      const windows = readJson('health.windows', {});
      const win = windows[key] || {};
      const start = Number.isFinite(Number(win.start)) ? Number(win.start) : 9;
      const interval = Math.max(5, Number(win.interval) || fallbackInterval);

      const clock = new Date();
      const minutes = clock.getHours() * 60 + clock.getMinutes();
      const index = Math.max(1, Math.floor((minutes - start * 60) / interval) + 1);

      const set = new Set(Array.isArray(slots[key]) ? slots[key] : []);
      set.add(index);
      slots[key] = [...set].sort((a, b) => a - b);

      if (typeof repo.setSetting === 'function') {
        repo.setSetting(slotsKey, JSON.stringify(slots));
      }
      await repo.saveHealth(date, { [key]: slots[key].length });
    };

    if (type === 'water') await markSlot('water', 20);
    else if (type === 'break') await markSlot('break_count', 60);
  } catch (_) {
    // Older build without the pending action.
  }
}

/**
 * Notes typed from the home-screen widget are written to SQLite directly.
 * This merges the small pending queue (in case a running app's in-memory
 * copy was written over them) and then clears it.
 */
async function mergeQuickNotes(repo) {
  try {
    const { registerPlugin } = await import('@capacitor/core');
    const QuickNotes = registerPlugin('QuickNotes');
    const { notes } = await QuickNotes.takePending();
    if (!Array.isArray(notes) || !notes.length) return;

    for (const note of notes) {
      const text = String(note.text || '').trim();
      if (!text) continue;
      const date = note.date || todayISO();
      const category = note.category || 'common';

      // Spoken to the widget bot: a time becomes a reminder instead
      // of a plain note.
      if (note.command) {
        const parsed = parseVoiceReminder(text);
        if (parsed) {
          await repo.saveCalendarItem({
            type: 'reminder',
            title: parsed.title,
            date: parsed.date,
            time: parsed.time,
            notes: '',
            remind_min: 0
          });
          continue;
        }
      }

      const items = (repo.notes(date)[category] || []).slice();
      if (items.some((item) => String(item.text || '').trim() === text)) continue;
      items.push({ text, status: '' });
      await repo.saveNotes(date, category, items);
    }

    await QuickNotes.clearPending();
  } catch (_) {
    // Older build without the widget bridge: nothing to merge.
  }
}

/**
 * Sale copy: burn belongs only to the workouts the user marked. Older
 * starter data had burn values on chores; clear them once so To Do and
 * Master stop showing a workout badge for Wake up, Bath, Deep work...
 */
function normalizeWorkoutBurn(repo) {
  if (!repo || typeof repo.tasks !== 'function' || typeof repo.saveTask !== 'function') return 0;
  const ids = new Set(workoutTaskIds(repo));
  let cleaned = 0;
  for (const task of repo.tasks()) {
    if (ids.has(String(task.id))) continue;
    if (!(Number(task.burn_calories) > 0)) continue;
    repo.saveTask({ id: task.id, burn_calories: 0 });
    cleaned++;
  }
  return cleaned;
}

async function boot() {
  const route = { ...store.get().route };
  let repo;
  let tables = null;
  let persistence = null;
  let firstLaunch = false;

  if (isNativePlatform()) {
    ({ repo, tables, persistence, firstLaunch } = await bootNative());
    route.date = todayISO();
  } else {
    const apiUrl = resolveApiUrl();
    if (apiUrl) {
      repo = createLegacyRepository(createLegacyApi({ url: apiUrl }));
      route.date = todayISO();
      await repo.refresh(route.date);
      await repo.refreshAux();
    } else {
      const url = new URL('../../tests/fixtures/export-sample.json', import.meta.url);
      const response = await fetch(url);
      if (!response.ok) throw new Error(`Could not load demo data: ${response.status}`);

      const bundle = await response.json();
      const imported = importBundle(bundle, { now: new Date().toISOString() });
      tables = imported.tables;
      repo = createMemoryRepository(tables);

      route.date = todayISO();
    }
  }

  window.location.replace(toHash(route));

  const profile = loadProfile(repo);
  document.documentElement.dataset.accent = profile.accent;

  store.set({
    repo, tables, persistence, ready: true, route, profile,
    restorePrompt: firstLaunch
  });
  scheduleNotificationSync(0);
  const cleanedBurn = normalizeWorkoutBurn(repo);
  if (persistence) await persistence.flush();
  if (cleanedBurn) store.set({ revision: store.get().revision + 1 });
  loadPermissions();
  flushNotificationActions();

  // Every launch checks for a newer APK (native only); the popup asks
  // before anything is downloaded.
  checkUpdates();
}

/* ── notifications ───────────────────────────────────────────── */

let notifTimer = null;

/** Reschedule after boot and after every write, coalesced. */
function scheduleNotificationSync(delay = 1500) {
  if (!isNativePlatform()) return;
  clearTimeout(notifTimer);
  notifTimer = setTimeout(async () => {
    const { tables, notifType } = store.get();
    if (!tables) return;
    try {
      const result = await syncNotifications(tables, new Date(), { healthStyle: notifType });
      if (result.skipped === 'not-native') return;
      if (result.skipped === 'permission') {
        store.set({
          notifStatus: {
            ok: false,
            message: 'permission denied — allow notifications in Android settings'
          }
        });
        return;
      }
      store.set({
        notifStatus: {
          ok: true,
          counts: result.counts || null,
          message: result.counts
            ? `Alarm ${result.counts.alarm} · On-screen ${result.counts.onscreen} · Pop-up ${result.counts.popup}${result.nextAt ? ' · next ' + new Date(result.nextAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}${result.exact === false ? ' · exact alarms off' : ''}`
            : `${result.scheduled} scheduled${result.exact === false ? ' · exact alarms off' : ''}`
        }
      });
    } catch (error) {
      console.warn('notifications:', error);
      store.set({ notifStatus: { ok: false, message: String(error.message || error) } });
    }
  }, delay);
}

/* ── render ─────────────────────────────────────────────────── */

function render(state) {
  if (!state.ready) return;

  if (!state.profile || !state.profile.done) {
    root.innerHTML = renderOnboarding({ ...state });
    return;
  }
  // The page behind the drawer and the popups must not scroll.
  const locked = Boolean(state.menuOpen || state.updateAvailable || state.updateProgress);
  document.documentElement.classList.toggle('locked', locked);

  // Keep the carousels where the user left them: a status tap must not
  // jump back to the first card.
  const carousels = ['.notes-track', '.master-track'].map((selector) => {
    const element = root.querySelector(selector);
    return { selector, left: element ? element.scrollLeft : 0 };
  });

  const routeView = buildRouteView(state.repo, state.route, { dashMonth: state.dashMonth });
  root.innerHTML = renderApp(routeView, state.route, {
    menuOpen: state.menuOpen,
    notifStatus: state.notifStatus,
    updateStatus: state.updateStatus,
    updateAvailable: state.updateAvailable,
    updateProgress: state.updateProgress,
    voiceLanguage: state.voiceLanguage,
    voiceStatus: state.voiceStatus,
    voiceDraft: state.voiceDraft,
    healthEdit: state.healthEdit,
    masterFolder: state.masterFolder,
    planNotice: state.planNotice,
    page: state.page,
    botOpen: state.botOpen,
    jarvisOn: state.jarvisOn,
    botLog: state.botLog,
    tour: tourStep(state.tourIndex),
    accent: state.profile ? state.profile.accent : 'blue',
    restorePrompt: state.restorePrompt,
    userName: state.profile ? state.profile.name : '',
    theme: state.theme,
    workView: state.workView,
    appVersion: APP_VERSION.name,
    permissions: state.permissions,
    notifType: state.notifType
  });

  for (const { selector, left } of carousels) {
    if (!left) continue;
    const element = root.querySelector(selector);
    if (element) element.scrollLeft = left;
  }

  paintTour(state);
}

/**
 * Highlight the control the current tour step talks about. Steps that
 * point at another tab switch to it first; a step whose control is not
 * on this screen at all is skipped.
 */
function paintTour(state) {
  for (const element of document.querySelectorAll('.tour-target')) {
    element.classList.remove('tour-target');
  }
  if (state.tourIndex === null || state.tourIndex === undefined) return;

  const step = tourStep(state.tourIndex);
  if (!step) return;

  // A demo step just shows the preview it wants - it never sends
  // a real notification.
  if (step.demo && state.notifType !== step.demo) {
    store.set({ notifType: step.demo });
    return;
  }

  // Show the page (or tab) the step talks about before pointing at it.
  if (step.page && state.page !== step.page) {
    store.set({ page: step.page });
    return;
  }
  if (!step.page && state.page) {
    store.set({ page: '' });
    return;
  }
  if (step.tab && state.route.tab !== step.tab) {
    navigate({ tab: step.tab });
    return;
  }

  const target = document.querySelector(step.target);
  if (!target) {
    const next = state.tourIndex + 1;
    setTimeout(() => {
      if (store.get().tourIndex === state.tourIndex) {
        store.set({ tourIndex: next < TOUR_STEPS.length ? next : null });
      }
    }, 0);
    return;
  }

  target.classList.add('tour-target');
  if (typeof target.scrollIntoView === 'function') {
    target.scrollIntoView({ block: 'center', behavior: 'auto' });
  }
  placeSpotlight();
}

/**
 * While the tour runs, only the tour card and the highlighted control
 * react to taps - everything behind them is locked.
 */
document.addEventListener(
  'click',
  (event) => {
    const index = store.get().tourIndex;
    if (index === null || index === undefined) return;
    if (event.target.closest && event.target.closest('.tour-card')) return;


    event.preventDefault();
    event.stopPropagation();
  },
  true
);

/**
 * Put the spotlight cut-out over the highlighted control. Everything
 * around it is dimmed with the theme accent; the control stays fully
 * visible (and tappable).
 */
function placeSpotlight() {
  const spot = document.querySelector('.tour-spotlight');
  const card = document.querySelector('.tour-card');
  if (!spot) return;

  const step = tourStep(store.get().tourIndex);
  const target = step ? document.querySelector(step.target) : null;
  if (!target) {
    spot.hidden = true;
    return;
  }

  const viewport = { width: window.innerWidth, height: window.innerHeight };
  const raw = target.getBoundingClientRect();
  const rect = spotlightRect(raw, 8, viewport);

  spot.hidden = false;
  spot.style.left = `${rect.left}px`;
  spot.style.top = `${rect.top}px`;
  spot.style.width = `${rect.width}px`;
  spot.style.height = `${rect.height}px`;

  if (!card) return;

  // The card never covers the highlighted control: it sits above or
  // below it (whichever has room) with an arrow pointing at it.
  const cardWidth = Math.min(430, viewport.width - 32);
  const cardHeight = card.offsetHeight || 190;
  const spaceBelow = viewport.height - (rect.top + rect.height);
  const placeBelow = spaceBelow >= cardHeight + 28 || rect.top < cardHeight + 40;

  const left = Math.max(
    16,
    Math.min(viewport.width - cardWidth - 16, raw.left + raw.width / 2 - cardWidth / 2)
  );
  card.style.left = `${left}px`;
  card.style.width = `${cardWidth}px`;

  if (placeBelow) {
    card.style.top = `${rect.top + rect.height + 20}px`;
    card.style.bottom = 'auto';
  } else {
    card.style.top = 'auto';
    card.style.bottom = `${viewport.height - rect.top + 20}px`;
  }

  card.classList.toggle('arrow-up', placeBelow);
  card.classList.toggle('arrow-down', !placeBelow);
  card.style.setProperty(
    '--arrow-x',
    `${Math.max(18, Math.min(cardWidth - 18, raw.left + raw.width / 2 - left))}px`
  );
}

window.addEventListener('resize', placeSpotlight);
window.addEventListener('scroll', placeSpotlight, true);

/**
 * Runs a bot command through the same repository calls the UI uses.
 * Returns the reply shown in the bot panel.
 */
async function runBotCommand(text) {
  const { repo, route } = store.get();
  const date = route.date;
  const command = parseCommand(text);

  try {
    if (command.type === 'open') {
      navigate({ tab: command.tab });
      return `Opening ${command.tab}.`;
    }

    if (command.type === 'water') {
      const current = Number(repo.health(date).water) || 0;
      await repo.saveHealth(date, { water: current + 1 });
      store.set({ revision: store.get().revision + 1 });
      return `Water: ${current + 1}.`;
    }

    if (command.type === 'task') {
      const tasks = buildRoutineView(repo, date).sections.flatMap((section) => section.tasks);
      const needle = command.name.toLowerCase();
      const task =
        tasks.find((entry) => String(entry.area || '').toLowerCase().includes(needle)) ||
        tasks.find((entry) => needle.includes(String(entry.area || '').toLowerCase()));

      if (!task) return `No task matching “${command.name}” today.`;
      await repo.saveEntry(date, task.id, { status: command.status });
      store.set({ revision: store.get().revision + 1 });
      return `${task.area} → ${command.status || 'empty'}`;
    }

    if (command.type === 'note') {
      const category = 'common';
      const items = (repo.notes(date)[category] || []).slice();
      items.push({ text: command.text, status: '' });
      await repo.saveNotes(date, category, items);
      store.set({ revision: store.get().revision + 1 });
      return `Note saved: ${command.text}`;
    }

    const parsed = parseVoiceReminder(text);
    if (parsed) {
      await repo.saveCalendarItem({
        type: 'reminder',
        title: parsed.title,
        date: parsed.date,
        time: parsed.time,
        notes: '',
        remind_min: 0
      });
      store.set({ revision: store.get().revision + 1 });
      return `Reminder: ${parsed.title} · ${describeVoiceReminder(parsed)}`;
    }
  } catch (error) {
    return String(error.message || error);
  }

  return 'Try: “water”, “mark wake up done”, “note buy milk”, “remind me at 6pm market”, “open health”.';
}

/* ── Jarvis mode: listen while the app is on screen ─────────── */
/*
 * No background service: the microphone runs only while the app is
 * visible (screen on), which keeps the battery cost low. Each heard
 * phrase starting with "Jarvis" is run as a bot command.
 */

let jarvisBusy = false;
let jarvisTimer = null;

function scheduleJarvis(delay = 600) {
  clearTimeout(jarvisTimer);
  if (!store.get().jarvisOn) return;
  jarvisTimer = setTimeout(jarvisLoop, delay);
}

async function jarvisLoop() {
  if (!store.get().jarvisOn || jarvisBusy) return;

  // Pause while the app is not on screen.
  if (typeof document !== 'undefined' && document.hidden) {
    scheduleJarvis(3000);
    return;
  }

  jarvisBusy = true;
  try {
    const { text, skipped } = await startVoiceInput({ language: store.get().voiceLanguage });
    if (skipped) {
      store.set({ jarvisOn: false, botLog: 'Voice is not available here.' });
      return;
    }

    const spoken = String(text || '').trim();
    const match = spoken.match(/^(?:hey\s+|ok\s+|okay\s+)?(?:jarvis|ஜார்விஸ்)[\s,.:]*(.*)$/i);
    if (match && match[1]) {
      const reply = await runBotCommand(match[1]);
      store.set({ botOpen: true, botLog: `“${spoken}” → ${reply}` });
    }
  } catch (_) {
    // Recognition errors must not stop the loop.
  } finally {
    jarvisBusy = false;
    scheduleJarvis();
  }
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && store.get().jarvisOn) scheduleJarvis(300);
});

function navigate(patch) {
  const route = { ...store.get().route, ...patch };
  if (sameRoute(route, store.get().route)) return;
  window.location.hash = toHash(route);
}

let updateRetries = 0;

/**
 * Check for a newer APK and show the popup when one exists. A launch
 * before the network is ready retries a few times so the popup really
 * does come up on its own.
 */
function checkUpdates({ retry = true } = {}) {
  runUpdateCheck({
    onStatus: (status) => store.set({ updateStatus: status }),
    // "Later" hides the popup for this session; a manual check or the
    // next launch asks again.
    onUpdateAvailable: (remote) => {
      if (!store.get().updateDismissed) store.set({ updateAvailable: remote });
    }
  }).then((result) => {
    if (result && !result.error) {
      updateRetries = 0;
      return;
    }
    if (retry && updateRetries < 3) {
      updateRetries++;
      setTimeout(() => checkUpdates({ retry }), 15000);
    }
  });
}

/** Minutes since midnight -> "HH:mm" (wrapping). */
function hhmm(minutes) {
  const value = ((Number(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
}

/** Editing a past day asks twice (the current day never does). */
function confirmPastDate(date) {
  const value = String(date || store.get().route.date || '');
  if (!value || value >= todayISO()) return true;
  if (!window.confirm(`You are editing ${value}, a past day. Continue?`)) return false;
  return window.confirm('Change past entries? This cannot be undone.');
}

/** Popup or animated on-screen style, remembered on the device. */
function resolveNotifType() {
  try {
    return window.localStorage.getItem('lifeos.notifType') === 'animation' ? 'animation' : 'popup';
  } catch (_) {
    return 'popup';
  }
}

/** System permissions the alarm features need (native only). */
async function loadPermissions() {
  if (!isNativePlatform()) return null;
  try {
    const { registerPlugin } = await import('@capacitor/core');
    const Alarm = registerPlugin('Alarm');
    const status = await Alarm.permissionStatus();
    store.set({ permissions: status });
    return status;
  } catch (_) {
    return null;
  }
}

async function openPermission(which) {
  const { registerPlugin } = await import('@capacitor/core');
  const Alarm = registerPlugin('Alarm');
  await Alarm.openPermission({ which });
}

/** Transient notice: shown for 5 seconds, then cleared. */
let noticeTimer = null;
function setNotice(message) {
  clearTimeout(noticeTimer);
  store.set({ planNotice: message });
  noticeTimer = setTimeout(() => store.set({ planNotice: '' }), 5000);
}

/** ISO date shifted by whole days ('' when unparseable). */
function shiftISO(iso, days) {
  const civil = parseISO(iso);
  if (!civil) return iso;
  const date = new Date(civil.y, civil.m0, civil.d + days);
  return toISO({ y: date.getFullYear(), m0: date.getMonth(), d: date.getDate() });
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

  store.set({ route: next, menuOpen: false });
}

store.subscribe(render);

let lastRevision = 0;
store.subscribe((state) => {
  if (state.revision !== lastRevision) {
    lastRevision = state.revision;
    scheduleNotificationSync();
  }
});

window.addEventListener('hashchange', () => {
  applyRoute(parseRoute(window.location.hash));
});

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && store.get().menuOpen) {
    store.set({ menuOpen: false });
  }
  if (event.key === 'Escape' && store.get().updateAvailable) {
    store.set({ updateAvailable: null });
  }
});

root.addEventListener('click', async (event) => {
  const target = event.target.closest('[data-action]');
  if (!target) return;

  const action = target.dataset.action;

  if (action === 'onboarding-accent') {
    const accent = target.dataset.accent || 'blue';
    document.documentElement.dataset.accent = accent;
    store.set({ profile: { ...store.get().profile, accent } });
    return;
  }

  if (action === 'onboarding-theme') {
    const theme = target.dataset.theme === 'light' ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme;
    try { window.localStorage.setItem('lifeos.theme', theme); } catch (_) { /* private mode */ }
    store.set({ theme });
    return;
  }

  if (action === 'onboarding-finish') {
    const input = root.querySelector('#onboarding-name');
    const profile = normalizeProfile({
      ...store.get().profile,
      name: input ? input.value : '',
      done: true
    });
    saveProfile(store.get().repo, profile);
    store.set({ profile, revision: store.get().revision + 1 });
    return;
  }

  if (action === 'bot-toggle') {
    store.set({ botOpen: !store.get().botOpen });
    return;
  }

  if (action === 'jarvis-toggle') {
    const on = !store.get().jarvisOn;
    store.set({
      jarvisOn: on,
      botLog: on ? 'Jarvis listening… say “Jarvis <command>”.' : (store.get().botLog || '')
    });
    if (on) scheduleJarvis(200);
    else clearTimeout(jarvisTimer);
    return;
  }

  if (action === 'bot-close') {
    store.set({ botOpen: false });
    return;
  }

  if (action === 'bot-voice') {
    (async () => {
      try {
        const { text } = await startVoiceInput({ language: store.get().voiceLanguage });
        if (!text) return;
        const reply = await runBotCommand(text);
        store.set({ botLog: `“${text}” → ${reply}` });
      } catch (error) {
        store.set({ botLog: `Voice failed: ${String(error.message || error)}` });
      }
    })();
    return;
  }

  if (action === 'open-page') {
    store.set({ page: target.dataset.page || '', menuOpen: false });
    return;
  }

  if (action === 'page-back') {
    const page = String(store.get().page || '');
    store.set({ page: page.includes('/') ? page.split('/')[0] : '' });
    return;
  }

  if (action === 'tour-start') {
    store.set({ page: '', tourIndex: 0 });
    return;
  }

  if (action === 'tour-next') {
    const index = store.get().tourIndex ?? 0;
    const next = index + 1;
    store.set({ tourIndex: next < TOUR_STEPS.length ? next : null });
    return;
  }

  if (action === 'tour-back') {
    const index = store.get().tourIndex ?? 0;
    store.set({ tourIndex: Math.max(0, index - 1) });
    return;
  }

  if (action === 'tour-skip') {
    store.set({ tourIndex: null });
    return;
  }

  if (action === 'theme-choice') {
    const theme = target.dataset.theme === 'light' ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme;
    try { window.localStorage.setItem('lifeos.theme', theme); } catch (_) { /* private mode */ }
    store.set({ theme });
    return;
  }

  if (action === 'accent-choice') {
    const accent = target.dataset.accent || 'blue';
    document.documentElement.dataset.accent = accent;
    const { repo } = store.get();
    const profile = normalizeProfile({ ...store.get().profile, accent });
    if (repo && typeof repo.setSetting === 'function') saveProfile(repo, profile);
    store.set({ profile, revision: store.get().revision + 1 });
    return;
  }

  if (action === 'toggle-menu') {
    store.set({ menuOpen: !store.get().menuOpen });
    return;
  }

  if (action === 'close-menu') {
    store.set({ menuOpen: false });
    return;
  }

  if (action === 'switch-tab') {
    navigate({ tab: target.dataset.tab });
    store.set({ menuOpen: false, page: '' });
    return;
  }

  if (action === 'notes-prev' || action === 'notes-next' || action === 'master-prev' || action === 'master-next') {
    const track = root.querySelector(action.startsWith('notes') ? '.notes-track' : '.master-track');
    if (!track || track.children.length === 0) return;

    const cards = [...track.children];
    const step = cards.length > 1
      ? cards[1].offsetLeft - cards[0].offsetLeft
      : track.clientWidth;
    const index = Math.round(track.scrollLeft / step);
    // Loops: before the first goes to the last, after the last to the first.
    const next = action.endsWith('next')
      ? (index + 1) % cards.length
      : (index - 1 + cards.length) % cards.length;

    track.scrollTo({ left: next * step, behavior: 'smooth' });
    return;
  }

  if (action === 'master-open') {
    store.set({ masterFolder: target.dataset.folder || '' });
    return;
  }

  if (action === 'master-back') {
    store.set({ masterFolder: '' });
    return;
  }

  if (action === 'backup-save') {
    (async () => {
      try {
        let content = buildBackup(store.get().tables);
        const password = backupPassword();
        if (password) content = await encryptBackup(content, password);

        const result = await saveTextFile(BACKUP_FILE, content, 'application/json');
        window.alert(`Backup saved to ${result.path || 'Downloads'}${password ? ' (encrypted)' : ''}`);
      } catch (error) {
        showError(error);
      }
    })();
    return;
  }

  if (action === 'backup-share') {
    (async () => {
      try {
        let content = buildBackup(store.get().tables);
        const password = backupPassword();
        if (password) content = await encryptBackup(content, password);

        const { registerPlugin } = await import('@capacitor/core');
        const Files = registerPlugin('Files');
        await Files.shareText({
          name: BACKUP_FILE,
          content,
          mime: 'application/json'
        });
      } catch (error) {
        showError(error);
      }
    })();
    return;
  }

  if (action === 'backup-restore' || action === 'restore-keep') {
    (async () => {
      try {
        const { registerPlugin } = await import('@capacitor/core');
        const Files = registerPlugin('Files');
        const picked = await Files.pickText();

        let text = picked.text;
        if (isEncryptedBackup(text)) {
          const password = window.prompt('This backup is encrypted. Enter its password:');
          if (password === null) return;
          text = await decryptBackup(text, password);
        }

        const { tables: restored, savedAt } = parseBackup(text);

        if (!window.confirm(`Restore the backup from ${savedAt || 'this file'}? Current data will be replaced.`)) {
          return;
        }

        const state = store.get();
        for (const table of TABLE_ORDER) state.tables[table] = restored[table];
        if (state.persistence) await state.persistence.flushAll();
        store.set({ revision: state.revision + 1, restorePrompt: false });
        window.alert('Backup restored');
      } catch (error) {
        showError(error);
      }
    })();
    return;
  }

  if (action === 'restore-fresh') {
    store.set({ restorePrompt: false });
    return;
  }

  // Sale copy only: put the bundled starter data back (see sale/README.md).
  if (action === 'starter-reset') {
    if (!window.confirm('Reload the starter data? Everything in the sale app is replaced except your name, theme and Google account.')) {
      return;
    }
    (async () => {
      const seed = await loadSeedBundle();
      if (!seed) throw new Error('No starter data is bundled in this build');

      const state = store.get();
      const isAccountSetting = (row) => /^(profile|cloud)\./.test(String(row.key || ''));
      const keptSettings = (state.tables.settings || []).filter(isAccountSetting);

      const imported = importBundle(seed, { now: new Date().toISOString() });
      for (const table of TABLE_ORDER) state.tables[table] = imported.tables[table] || [];
      state.tables.settings = [
        ...keptSettings,
        ...(state.tables.settings || []).filter((row) => !isAccountSetting(row))
      ];

      if (state.persistence) await state.persistence.flushAll();
      window.location.reload();
    })().catch(showError);
    return;
  }

  if (action === 'notif-type') {
    const type = target.dataset.type === 'animation' ? 'animation' : 'popup';
    try { window.localStorage.setItem('lifeos.notifType', type); } catch (_) { }
    store.set({ notifType: type });
    scheduleNotificationSync(0);
    return;
  }

  if (action === 'permission-check') {
    loadPermissions();
    return;
  }

  if (action === 'permission-open') {
    openPermission(target.dataset.which)
      .then(() => setTimeout(loadPermissions, 1200))
      .catch(showError);
    return;
  }

  if (action === 'test-notification') {
    sendTestNotification()
      .then((result) => {
        if (result.skipped === 'permission') {
          store.set({
            notifStatus: {
              ok: false,
              message: 'permission denied - allow notifications in Android settings'
            }
          });
        } else if (result.scheduled) {
          store.set({ notifStatus: { ok: true, message: 'test notification in 5 s' } });
        }
      })
      .catch((error) =>
        store.set({ notifStatus: { ok: false, message: String(error.message || error) } })
      );
    return;
  }

  if (action === 'test-alarm') {
    sendTestAlarm()
      .then((result) => {
        if (result.skipped === 'permission') {
          store.set({
            notifStatus: {
              ok: false,
              message: 'permission denied - allow notifications in Android settings'
            }
          });
        } else if (result.scheduled) {
          store.set({ notifStatus: { ok: true, message: 'test animation in 10 s' } });
        }
      })
      .catch((error) =>
        store.set({ notifStatus: { ok: false, message: String(error.message || error) } })
      );
    return;
  }

  if (action === 'pin-widget') {
    (async () => {
      try {
        const { registerPlugin } = await import('@capacitor/core');
        const QuickNotes = registerPlugin('QuickNotes');
        await QuickNotes.pinWidget();
      } catch (error) {
        showError(error);
      }
    })();
    return;
  }

  if (action === 'voice-reminder') {
    if (!isNativePlatform()) {
      store.set({ voiceStatus: 'Voice input needs the Android app.' });
      return;
    }

    store.set({ voiceStatus: 'Listening… speak now.', voiceDraft: null });

    startVoiceInput({ language: store.get().voiceLanguage })
      .then(({ text, skipped }) => {
        if (skipped) {
          store.set({ voiceStatus: 'Voice input is not available here.' });
          return;
        }

        const spoken = String(text || '').trim();
        const parsed = parseVoiceReminder(spoken);

        if (!parsed) {
          store.set({
            voiceStatus: `Heard: “${spoken}” — no time found. Set one below and Save.`,
            voiceDraft: { title: spoken }
          });
          return;
        }

        store.set({
          voiceStatus: `Heard: “${spoken}” → ${describeVoiceReminder(parsed)} · check and Save`,
          voiceDraft: {
            title: parsed.title,
            date: parsed.date,
            time: parsed.time,
            notes: '',
            remind_min: 0
          }
        });
      })
      .catch((error) =>
        store.set({ voiceStatus: `Voice input failed: ${String(error.message || error)}` })
      );
    return;
  }

  if (action === 'toggle-theme') {
    const theme = store.get().theme === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.theme = theme;
    try { window.localStorage.setItem('lifeos.theme', theme); } catch (_) { /* private mode */ }
    store.set({ theme });
    return;
  }

  if (action === 'check-updates') {
    store.set({ updateStatus: { ok: true, message: 'checking…' }, updateDismissed: false });
    checkUpdates({ retry: false });
    return;
  }

  if (action === 'update-now') {
    const remote = store.get().updateAvailable;
    store.set({
      updateAvailable: null,
      updateProgress: remote ? { percent: 0, received: 0, total: 0 } : null
    });
    if (remote) {
      downloadAndInstallUpdate(remote, {
        onStatus: (status) => store.set({ updateStatus: status }),
        onProgress: (progress) => store.set({ updateProgress: progress })
      }).then(() => store.set({ updateProgress: null }));
    }
    return;
  }

  if (action === 'update-later') {
    store.set({ updateAvailable: null, updateDismissed: true });
    return;
  }

  if (action === 'task-copy') {
    const { repo } = store.get();
    const all = (store.get().tables && store.get().tables.tasks) || repo.tasks();
    const source = all.find((task) => task.id === target.dataset.id);
    if (!source) return;

    const used = new Set(all.map((task) => task.id));
    let id = `${source.id}-copy`;
    let n = 2;
    while (used.has(id)) id = `${source.id}-copy${n++}`;

    try {
      clearError();
      await repo.saveTask({
        ...source,
        id,
        area: `${source.area} (copy)`,
        sort_order: (Number(source.sort_order) || 0) + 1
      });
      store.set({ revision: store.get().revision + 1 });
    } catch (error) {
      showError(error);
    }
    return;
  }

  if (action === 'task-workout-toggle') {
    const { repo } = store.get();
    const id = String(target.dataset.id || '');
    const ids = workoutTaskIds(repo);
    const marked = ids.includes(id);
    const next = marked ? ids.filter((entry) => entry !== id) : [...ids, id];

    try {
      clearError();
      if (marked) await repo.saveTask({ id, burn_calories: 0 });
      else if (!(Number(target.dataset.burn) > 0)) await repo.saveTask({ id, burn_calories: 50 });
      repo.setSetting(WORKOUT_ID_SETTING, JSON.stringify(next));
      store.set({ revision: store.get().revision + 1 });
    } catch (error) {
      showError(error);
    }
    return;
  }

  if (action === 'task-delete') {
    if (!window.confirm('Delete this task and its entries?')) return;
    try {
      clearError();
      await store.get().repo.deleteTask(target.dataset.id);
      store.set({ revision: store.get().revision + 1 });
    } catch (error) {
      showError(error);
    }
    return;
  }

  if (action === 'cycle-status') {
    const { task, date, status } = target.dataset;
    if (!confirmPastDate(date)) return;
    try {
      clearError();
      const next = nextStatus(status);
      await store.get().repo.saveEntry(date, task, { status: next });

      // Patch the row in place: a full re-render makes the list flicker.
      const row = target.closest('.task');
      if (row) {
        row.classList.remove('task-yes', 'task-no', 'task-partial');
        if (next) row.classList.add(`task-${next.toLowerCase()}`);
        target.dataset.status = next;
        target.innerHTML = statusIcon(next);
        target.title = statusLabel(next);
        const label = row.querySelector('.task-label');
        if (label) label.textContent = statusLabel(next);
      }

      const completion = store.get().repo.completion(date);
      const pctEl = root.querySelector('.hdr .pct');
      if (pctEl) pctEl.textContent = progressText(completion);
      const fill = root.querySelector('.hdr .pfill');
      if (fill) fill.style.width = `${completion.pct}%`;
    } catch (error) {
      showError(error);
    }
    return;
  }

  if (action === 'edit-actual') {
    const form = target.closest('.task')?.querySelector('.actual-form');
    if (form) form.hidden = !form.hidden;
    return;
  }

  if (action === 'health-slot') {
    // Pointer taps and drags are committed by the pointer handlers
    // below; this path is only for keyboard activation.
    if (event.detail !== 0) return;
    applyHealthRange(target, Number(target.dataset.slot), Number(target.dataset.slot));
    return;
  }

  if (action === 'steps-auto') {
    (async () => {
      try {
        if (!(await stepsAvailable())) {
          showError(new Error('This device has no step counter'));
          return;
        }
        await startSteps();
        const detected = await readSteps();
        await resetSteps();

        const form = target.closest('form') || root;
        const phoneInput = form.querySelector('input[name="steps_phone"]');
        const watchInput = form.querySelector('input[name="steps_watch"]');
        const totalInput = form.querySelector('input[name="steps_total"]');

        if (phoneInput) {
          phoneInput.value = String((Number(phoneInput.value) || 0) + detected);
        }
        if (totalInput) {
          totalInput.value = String(
            (Number(phoneInput && phoneInput.value) || 0) +
            (Number(watchInput && watchInput.value) || 0)
          );
        }

        if (!detected) {
          showError(new Error('No new steps yet - walk with the phone and tap Auto again'));
        }
      } catch (error) {
        showError(error);
      }
    })();
    return;
  }

  if (action === 'health-edit') {
    const label = target.dataset.label || target.dataset.key || 'this section';
    if (!window.confirm(`Edit the ${label} section?`)) return;
    store.set({ healthEdit: target.dataset.key });
    return;
  }

  if (action === 'health-edit-cancel') {
    store.set({ healthEdit: null });
    return;
  }

  if (action === 'health-delete') {
    const key = target.dataset.key;
    const label = target.dataset.label || key;
    if (!window.confirm(`Delete the ${label} section?`)) return;
    if (!window.confirm(`Really delete ${label}? Its saved slots will be hidden.`)) return;

    const { repo } = store.get();
    if (target.dataset.custom === '1') {
      const custom = settingJSON(repo, 'health.custom', []);
      if (typeof repo.setSetting === 'function') {
        // Items saved without an id are keyed by their index ("custom-3").
        repo.setSetting(
          'health.custom',
          JSON.stringify(
            custom.filter((item, index) => String(item.id || `custom-${index}`) !== String(key))
          )
        );
      }
    } else {
      const hidden = settingJSON(repo, 'health.hidden', []);
      if (!hidden.includes(key)) hidden.push(key);
      if (typeof repo.setSetting === 'function') {
        repo.setSetting('health.hidden', JSON.stringify(hidden));
      }
    }
    store.set({ healthEdit: null, revision: store.get().revision + 1 });
    return;
  }

  if (action === 'health-restore') {
    const { repo } = store.get();
    const hidden = settingJSON(repo, 'health.hidden', []).filter(
      (item) => item !== target.dataset.key
    );
    if (typeof repo.setSetting === 'function') {
      repo.setSetting('health.hidden', JSON.stringify(hidden));
    }
    store.set({ revision: store.get().revision + 1 });
    return;
  }

  if (action === 'health-custom-delete') {
    if (!window.confirm('Delete this section?')) return;
    const { repo } = store.get();
    const custom = settingJSON(repo, 'health.custom', []);
    if (typeof repo.setSetting === 'function') {
      repo.setSetting(
        'health.custom',
        JSON.stringify(custom.filter((item) => String(item.id) !== String(target.dataset.id)))
      );
    }
    store.set({ healthEdit: null, revision: store.get().revision + 1 });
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
      if (!confirmPastDate(route.date)) return;
      items[index] = { ...items[index], status: nextNoteStatus(items[index].status) };
    } else {
      if (!window.confirm(`Delete this note?\n\n${items[index].text || ''}`)) return;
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

  if (action === 'food-catalogue-delete') {
    if (!window.confirm('Delete this food from the list?')) return;
    const { repo } = store.get();
    try {
      clearError();
      await repo.deleteFood(target.dataset.name);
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

/* ── health slot range picker ───────────────────────────────── */
/*
 * Tap toggles one slot. Drag (or "hover with the mouse held"), calendar
 * style, previews the whole range: the anchor decides whether the range
 * turns on or off, and the slots in between get a partial highlight.
 * Releasing writes the range in one go.
 */

let healthDrag = null;

function healthSlotButtons(container) {
  return [...container.querySelectorAll('[data-action="health-slot"]')];
}

function paintHealthDrag() {
  if (!healthDrag) return;
  const { container, anchor, current } = healthDrag;
  const low = Math.min(anchor, current);
  const high = Math.max(anchor, current);
  const anchorButton = container.querySelector(`[data-slot="${anchor}"]`);
  const turningOn = !anchorButton || anchorButton.getAttribute('aria-pressed') !== 'true';

  for (const button of healthSlotButtons(container)) {
    const slot = Number(button.dataset.slot);
    const inside = slot >= low && slot <= high;
    button.classList.toggle('range-preview', inside);
    button.classList.toggle('range-on', inside && turningOn);
    button.classList.toggle('range-off', inside && !turningOn);
  }
}

function clearHealthDragPaint() {
  if (!healthDrag) return;
  for (const button of healthSlotButtons(healthDrag.container)) {
    button.classList.remove('range-preview', 'range-on', 'range-off');
  }
}

async function applyHealthRange(anchorButton, from, to) {
  if (!anchorButton) return;

  const { key } = anchorButton.dataset;
  const { repo, route } = store.get();
  if (!confirmPastDate(route.date)) return;
  const settingKey = `health.slots.${route.date}`;

  let slots = {};
  try {
    const raw = typeof repo.setting === 'function' ? repo.setting(settingKey, '') : '';
    slots = raw ? JSON.parse(raw) : {};
  } catch (_) {
    slots = {};
  }

  const turningOn = anchorButton.getAttribute('aria-pressed') !== 'true';
  const set = new Set(Array.isArray(slots[key]) ? slots[key] : []);
  const low = Math.min(from, to);
  const high = Math.max(from, to);
  for (let slot = low; slot <= high; slot++) {
    if (turningOn) set.add(slot);
    else set.delete(slot);
  }
  slots[key] = [...set].sort((a, b) => a - b);

  try {
    clearError();
    if (typeof repo.setSetting === 'function') {
      repo.setSetting(settingKey, JSON.stringify(slots));
    }
    // Custom sections have no health_days column; their checked slots
    // live in the settings JSON only.
    if (!key.startsWith('custom-')) {
      await repo.saveHealth(route.date, { [key]: slots[key].length });
    }
    store.set({ revision: store.get().revision + 1 });
  } catch (error) {
    showError(error);
  }
}

root.addEventListener('pointerdown', (event) => {
  const target = event.target.closest('[data-action="health-slot"]');
  if (!target) return;
  if (event.pointerType === 'mouse' && event.button !== 0) return;

  healthDrag = {
    key: target.dataset.key,
    anchor: Number(target.dataset.slot),
    current: Number(target.dataset.slot),
    container: target.closest('.health-grid')
  };
  paintHealthDrag();
});

root.addEventListener('pointerover', (event) => {
  if (!healthDrag) return;
  const target = event.target.closest('[data-action="health-slot"]');
  if (!target) return;
  if (target.dataset.key !== healthDrag.key) return;
  if (target.closest('.health-grid') !== healthDrag.container) return;

  const slot = Number(target.dataset.slot);
  if (slot === healthDrag.current) return;
  healthDrag.current = slot;
  paintHealthDrag();
});

window.addEventListener('pointerup', () => {
  if (!healthDrag) return;
  const drag = healthDrag;
  healthDrag = null;
  clearHealthDragPaint();

  const anchorButton = drag.container.querySelector(`[data-slot="${drag.anchor}"]`);
  applyHealthRange(anchorButton, drag.anchor, drag.current);
});

window.addEventListener('pointercancel', () => {
  if (!healthDrag) return;
  clearHealthDragPaint();
  healthDrag = null;
});

/* ── master carousel: swiping loops around ─────────────────── */

let carouselTouchX = null;

root.addEventListener('touchstart', (event) => {
  const track = event.target.closest('.master-track, .notes-track');
  carouselTouchX = track && event.touches[0] ? event.touches[0].clientX : null;
}, { passive: true });

root.addEventListener('touchend', (event) => {
  const track = event.target.closest('.master-track, .notes-track');
  const startX = carouselTouchX;
  carouselTouchX = null;
  if (!track || startX === null) return;

  const touch = event.changedTouches[0];
  if (!touch) return;
  const delta = touch.clientX - startX;

  const atEnd = track.scrollLeft + track.clientWidth >= track.scrollWidth - 8;
  const atStart = track.scrollLeft <= 8;

  if (atEnd && delta < -40) {
    track.scrollTo({ left: 0, behavior: 'smooth' });
  } else if (atStart && delta > 40) {
    track.scrollTo({ left: track.scrollWidth, behavior: 'smooth' });
  }
}, { passive: true });

root.addEventListener('submit', async (event) => {
  const form = event.target;
  if (!form.dataset.form) return;
  event.preventDefault();

  const { repo, route } = store.get();

  if (form.dataset.form === 'bot-send') {
    const data = new FormData(form);
    const text = String(data.get('command') || '').trim();
    if (!text) return;
    const reply = await runBotCommand(text);
    store.set({ botLog: reply });
    return;
  }

  if (form.dataset.form === 'reminder-offsets') {
    const data = new FormData(form);
    const offsets = data.getAll('offset').map(Number).filter((n) => Number.isFinite(n));
    if (typeof repo.setSetting === 'function') {
      repo.setSetting('reminder.offsets', JSON.stringify(offsets));
    }
    store.set({ revision: store.get().revision + 1 });
    return;
  }

  if (form.dataset.form === 'profile-save') {
    const data = new FormData(form);
    const profile = normalizeProfile({
      ...store.get().profile,
      name: String(data.get('name') || '')
    });
    saveProfile(repo, profile);
    store.set({ profile, revision: store.get().revision + 1 });
    return;
  }

  if (form.dataset.form === 'health-window-save' || form.dataset.form === 'health-custom-save') {
    const data = new FormData(form);
    const key = form.dataset.key;
    const interval = Math.max(
      5,
      (Number(data.get('interval')) || 1) * (data.get('interval_unit') === 'hour' ? 60 : 1)
    );
    const window = {
      start: Number(data.get('start')),
      end: Number(data.get('end')),
      interval
    };

    if (form.dataset.form === 'health-window-save') {
      const windows = settingJSON(repo, 'health.windows', {});
      windows[key] = window;
      if (typeof repo.setSetting === 'function') {
        repo.setSetting('health.windows', JSON.stringify(windows));
      }
    } else {
      const custom = settingJSON(repo, 'health.custom', []).map((item, index) =>
        // Items saved without an id are keyed by their index ("custom-3").
        String(item.id || `custom-${index}`) === String(key)
          ? {
              ...item,
              id: item.id || `custom-${index}`,
              title: String(data.get('title') || item.title || 'Custom'),
              start: window.start,
              end: window.end,
              interval
            }
          : item
      );
      if (typeof repo.setSetting === 'function') {
        repo.setSetting('health.custom', JSON.stringify(custom));
      }
    }

    store.set({ healthEdit: null, revision: store.get().revision + 1 });
    return;
  }

  if (form.dataset.form === 'health-count-save') {
    const data = new FormData(form);
    const counts = settingJSON(repo, 'health.counts', {});
    counts[form.dataset.key] = Math.max(1, Number(data.get('count')) || 1);
    if (typeof repo.setSetting === 'function') {
      repo.setSetting('health.counts', JSON.stringify(counts));
    }
    store.set({ healthEdit: null, revision: store.get().revision + 1 });
    return;
  }

  if (form.dataset.form === 'health-custom-add') {
    const data = new FormData(form);
    const title = String(data.get('title') || '').trim();
    if (!title) return;

    const custom = settingJSON(repo, 'health.custom', []);
    const icons = ['leaf', 'smile', 'droplet', 'walk', 'clock', 'health', 'workout', 'food', 'notes', 'transform'];
    custom.push({
      id: `custom-${Date.now().toString(36)}`,
      title,
      start: Number(data.get('start')),
      end: Number(data.get('end')),
      interval: Math.max(
        5,
        (Number(data.get('interval')) || 1) * (data.get('interval_unit') === 'hour' ? 60 : 1)
      ),
      icon: icons[Math.floor(Math.random() * icons.length)]
    });
    if (typeof repo.setSetting === 'function') {
      repo.setSetting('health.custom', JSON.stringify(custom));
    }
    form.reset();
    store.set({ revision: store.get().revision + 1 });
    return;
  }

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

  if (form.dataset.form === 'food-save') {
    const data = new FormData(form);
    const name = String(data.get('name') || '').trim();
    if (!name) return;

    const original = String(data.get('original') || '');
    try {
      clearError();
      if (original && original !== name) await repo.deleteFood(original);
      await repo.saveFood({
        name,
        meal_types: String(data.get('meal_types') || '').trim(),
        category: String(data.get('category') || '').trim(),
        sub_category: String(data.get('sub_category') || '').trim(),
        calories: Number(data.get('calories')) || 0,
        protein: Number(data.get('protein')) || 0,
        default_qty: Number(data.get('default_qty')) || 1,
        is_default: data.get('is_default') ? 1 : 0
      });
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
    const options = data.getAll('remind_opt').map(String);
    if (!options.length) {
      showError(new Error('Pick at least one reminder option'));
      return;
    }

    let date = String(data.get('date') || '');
    let time = String(data.get('time') || '');
    let remindMin = Number(data.get('remind_min')) || 0;

    // Most specific option wins; "before" only sets the lead time.
    if (options.includes('morning')) {
      time = '08:00';
      remindMin = 0;
    }
    if (options.includes('prevnight')) {
      date = shiftISO(date || todayISO(), -1);
      time = '20:00';
      remindMin = 0;
    }
    if (options.includes('custom')) {
      // A custom reminder is stored as a lead time before the event
      // (the data model has one reminder per item). A custom time after
      // the event falls back to reminding exactly at the event.
      const customDate = String(data.get('custom_date') || '');
      const customTime = String(data.get('custom_time') || '');
      const eventAt = date && time ? new Date(`${date}T${time}:00`) : null;
      const customAt = customDate && customTime ? new Date(`${customDate}T${customTime}:00`) : null;

      if (eventAt && customAt &&
          !Number.isNaN(eventAt.getTime()) && !Number.isNaN(customAt.getTime())) {
        remindMin = Math.max(0, Math.round((eventAt.getTime() - customAt.getTime()) / 60000));
      }
    }

    const item = {
      type: String(data.get('type') || 'reminder'),
      title: String(data.get('title') || '').trim(),
      date,
      time,
      notes: String(data.get('notes') || '').trim(),
      remind_min: remindMin
    };
    if (!item.title) return;
    if (form.dataset.id) item.id = form.dataset.id;

    try {
      clearError();
      const saved = await repo.saveCalendarItem(item);

      // Same day: push the later reminders instead of stacking at one time.
      // A reminder has no end, so a 30 minute block is assumed.
      if (saved && saved.id && saved.date) {
        const day = repo.calendarItems()
          .filter((entry) => entry.date === saved.date)
          .map((entry) => {
            const start = minutesOfTime(entry.time);
            return start === null
              ? null
              : { id: entry.id, start, end: start + 30, item: entry };
          })
          .filter(Boolean);

        for (const [eventId, delta] of cascadeAfter(day, saved.id)) {
          const entry = day.find((row) => row.id === eventId);
          await repo.saveCalendarItem({ ...entry.item, time: hhmm(entry.start + delta) });
        }
      }

      store.set({
        revision: store.get().revision + 1,
        voiceDraft: null,
        voiceStatus: ''
      });
    } catch (error) {
      showError(error);
    }
    return;
  }

  if (form.dataset.form === 'work-report-add') {
    const data = new FormData(form);
    const name = String(data.get('name') || '').trim();
    if (!name) return;

    const reports = currentReports(repo);
    if (!reports.includes(name)) reports.push(name);
    if (typeof repo.setSetting === 'function') {
      repo.setSetting('work.reports', JSON.stringify(reports));
    }
    form.reset();
    store.set({ revision: store.get().revision + 1 });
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

  if (form.dataset.form === 'actual-save') {
    const taskId = form.dataset.task;
    if (!confirmPastDate(store.get().route.date)) return;
    const data = new FormData(form);
    const start = String(data.get('start') || '');
    const end = String(data.get('end') || '');
    if (!start) return;

    const { repo, route } = store.get();
    const flat = buildRoutineView(repo, route.date).sections.flatMap((section) => section.tasks);
    const index = flat.findIndex((task) => task.id === taskId);
    if (index < 0) return;

    const base = minutesOfTime(parseTimeRange(flat[index].planned).start);
    const newStart = minutesOfTime(start);
    const delta = base !== null && newStart !== null ? newStart - base : 0;

    try {
      clearError();
      await repo.saveEntry(route.date, taskId, { actual_time: formatTimeRange(start, end) });

      // The actual time moved: shift every later event by the same delta
      // so the rest of the day still lines up.
      if (delta !== 0) {
        for (const task of flat.slice(index + 1)) {
          if (task.minutes === null || task.minutes === undefined) continue;
          const planned = parseTimeRange(task.planned);
          const plannedStart = minutesOfTime(planned.start);
          if (plannedStart === null) continue;
          const plannedEnd = minutesOfTime(planned.end);

          const patch = {
            planned_time: formatTimeRange(
              hhmm(plannedStart + delta),
              plannedEnd !== null ? hhmm(plannedEnd + delta) : ''
            )
          };

          const actual = parseTimeRange(task.actual);
          const actualStart = minutesOfTime(actual.start);
          if (actualStart !== null) {
            const actualEnd = minutesOfTime(actual.end);
            patch.actual_time = formatTimeRange(
              hhmm(actualStart + delta),
              actualEnd !== null ? hhmm(actualEnd + delta) : ''
            );
          }

          await repo.saveEntry(route.date, task.id, patch);
        }
      }

      store.set({ revision: store.get().revision + 1 });
    } catch (error) {
      showError(error);
    }
    return;
  }

  if (form.dataset.form === 'activity-save') {
    const data = new FormData(form);
    const phone = Math.max(0, Number(data.get('steps_phone')) || 0);
    const watch = Math.max(0, Number(data.get('steps_watch')) || 0);
    const values = {
      steps: phone + watch,
      cycling_m: Number(data.get('cycling_m')) || 0,
      skipping: Number(data.get('skipping')) || 0
    };
    try {
      clearError();
      // The database keeps the total; the phone/watch split is UI state.
      if (typeof repo.setSetting === 'function') {
        repo.setSetting(`activity.watch_steps.${route.date}`, String(watch));
      }
      await repo.saveHealth(route.date, values);
      store.set({ revision: store.get().revision + 1 });
    } catch (error) {
      showError(error);
    }
    return;
  }

  if (form.dataset.form === 'task-save') {
    const data = new FormData(form);
    const area = String(data.get('area') || '').trim();
    if (!area) return;

    let id = String(data.get('id') || '').trim();
    if (!id) {
      const tables = store.get().tables;
      const used = new Set(((tables && tables.tasks) || repo.tasks()).map((task) => task.id));
      id = uniqueSlug(slugifyArea(area), used);
    }

    const days = data.getAll('days').map((day) => String(day).toUpperCase());
    const weekPart = String(data.get('week_part') || '');
    const alternate = weekPart ? `${days.join(',')}|${weekPart}` : days.join(',');

    const task = {
      id,
      area,
      planned_time: formatTimeRange(data.get('time_start'), data.get('time_end')),
      alternate_days: alternate,
      burn_calories: Math.max(0, Number(data.get('burn_calories')) || 0)
    };

    try {
      clearError();
      await repo.saveTask(task);

      // A burn value adds the task to the workout list; 0 removes it.
      const ids = workoutTaskIds(repo);
      const marked = ids.includes(id);
      if (task.burn_calories > 0 && !marked) {
        repo.setSetting(WORKOUT_ID_SETTING, JSON.stringify([...ids, id]));
      } else if (task.burn_calories === 0 && marked) {
        repo.setSetting(WORKOUT_ID_SETTING, JSON.stringify(ids.filter((entry) => entry !== id)));
      }

      // The new time pushes the later tasks instead of overlapping them.
      const timed = repo.tasks()
        .map((entry) => {
          const range = parseTimeRange(entry.planned_time);
          const start = minutesOfTime(range.start);
          const end = minutesOfTime(range.end);
          return start === null
            ? null
            : { id: entry.id, start, end: end !== null ? end : start + 30 };
        })
        .filter(Boolean);

      for (const [taskId, delta] of cascadeAfter(timed, id)) {
        const item = timed.find((entry) => entry.id === taskId);
        const range = parseTimeRange(repo.task(taskId).planned_time);
        await repo.saveTask({
          id: taskId,
          planned_time: formatTimeRange(
            hhmm(item.start + delta),
            range.end ? hhmm(item.end + delta) : ''
          )
        });
      }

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

root.addEventListener('input', (event) => {
  const target = event.target;
  if (target.name !== 'steps_phone' && target.name !== 'steps_watch') return;

  const form = target.closest('form');
  if (!form) return;

  const total = form.querySelector('input[name="steps_total"]');
  const phone = Number((form.querySelector('input[name="steps_phone"]') || {}).value) || 0;
  const watch = Number((form.querySelector('input[name="steps_watch"]') || {}).value) || 0;
  if (total) total.value = String(phone + watch);
});

root.addEventListener('change', async (event) => {
  const target = event.target;

  if (target.dataset.action === 'voice-language') {
    store.set({ voiceLanguage: target.value });
    return;
  }

  if (target.dataset.action === 'change-date' && target.value) {
    if (target.value > todayISO()) {
      showError(new Error('You cannot pick a day after today'));
      target.value = store.get().route.date || todayISO();
      return;
    }
    navigate({ date: target.value });
    return;
  }

  if (target.dataset.action === 'dash-month' && target.value) {
    store.set({ dashMonth: target.value });
    return;
  }

  if (target.dataset.action === 'copy-alternate' && target.value) {
    const form = target.closest('form');
    const tables = store.get().tables;
    const all = (tables && tables.tasks) || store.get().repo.tasks();
    const source = all.find((task) => task.id === target.value);
    if (!form || !source) return;

    const raw = String(source.alternate_days || '').trim();
    const [dayPart, weekPart] = raw.includes('|')
      ? raw.split('|')
      : [raw.startsWith('Week') ? '' : raw, raw.startsWith('Week') ? raw : ''];
    const tokens = dayPart.split(',').map((day) => day.trim().toUpperCase()).filter(Boolean);

    form.querySelectorAll('input[name="days"]').forEach((input) => {
      input.checked = tokens.includes(input.value);
    });
    const week = form.querySelector('select[name="week_part"]');
    if (week) week.value = weekPart || '';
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

/* ── notification actions (Yes / No buttons) ────────────────── */
/*
 * Yes/No only updates the data; it never navigates the app. The
 * action can arrive before boot has finished (cold start), so it is
 * queued and applied once the repository exists. Afterwards the
 * native side sends the task back to the background so the tap
 * stays an update, not an app session.
 */

const pendingNotificationActions = [];

async function leaveAfterNotificationAction() {
  try {
    const { registerPlugin } = await import('@capacitor/core');
    const AppControl = registerPlugin('AppControl');
    await AppControl.moveToBackground();
  } catch (_) {
    // Web preview or an older build: nothing to minimize.
  }
}

function applyNotificationAction(event) {
  const extra = (event.notification && event.notification.extra) || {};


  const state = store.get();
  const repo = state.repo;
  const patch = notificationActionPatch(event.actionId, extra);

  if (!patch) {
    // Nothing to record (No on a water nudge, reminders, ...): the
    // plugin already dismissed the notification.
    leaveAfterNotificationAction();
    return;
  }

  const date = patch.date || state.route.date;

  let save;
  try {
    if (patch.kind === 'water') {
      const current = Number(repo.health(date).water) || 0;
      save = repo.saveHealth(date, { water: current + 1 });
    } else {
      save = repo.saveEntry(date, patch.taskId, { status: patch.status });
    }
  } catch (error) {
    showError(error);
    leaveAfterNotificationAction();
    return;
  }

  Promise.resolve(save)
    .then(async () => {
      const { persistence } = store.get();
      if (persistence && typeof persistence.flush === 'function') await persistence.flush();
      store.set({ revision: store.get().revision + 1 });
    })
    .catch(showError)
    .finally(() => leaveAfterNotificationAction());
}

function queueNotificationAction(event) {
  const state = store.get();
  if (!state.ready || !state.repo) {
    pendingNotificationActions.push(event);
    return;
  }
  applyNotificationAction(event);
}


function flushNotificationActions() {
  while (pendingNotificationActions.length) {
    applyNotificationAction(pendingNotificationActions.shift());
  }
}

if (isNativePlatform()) {
  import('@capacitor/local-notifications').then(({ LocalNotifications }) => {
    LocalNotifications.addListener('localNotificationActionPerformed', (event) => {
      queueNotificationAction(event);
    });
  });
}

// Uninstall cannot be intercepted on Android, so save the latest data to
// Downloads whenever the app goes to the background; a reinstall can then
// restore it (Keep data / Start fresh on first launch, or Settings).
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'hidden') return;
  if (!isNativePlatform()) return;

  const { tables } = store.get();
  if (!tables) return;

  const content = buildBackup(tables);
  saveTextFile(BACKUP_FILE, content, 'application/json').catch(() => {
    // A failed background backup must never interrupt the app.
  });
});

registerWorkActions({
  root,
  store,
  showError,
  clearError,
  setNotice,
  navigate,
  confirmPastDate
});

boot().catch((error) => {
  console.error(error);
  root.innerHTML = `<p class="empty">Could not start the preview: ${error.message}</p>`;
});

/* The app always follows the phone's date, even across midnight. */
let syncedToday = todayISO();

function syncDeviceDate() {
  const now = todayISO();
  if (now === syncedToday) return;
  const wasToday = store.get().route.date === syncedToday;
  syncedToday = now;
  if (wasToday) navigate({ date: now });
}

setInterval(syncDeviceDate, 60000);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  syncDeviceDate();
  // A release can appear while the app is open; ask on return to the app.
  checkUpdates({ retry: false });
});

/* Offline shell in the browser build; the native app bundles its assets. */
if (!isNativePlatform() && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((error) => {
      console.warn('Service worker registration failed', error);
    });
  });
}
