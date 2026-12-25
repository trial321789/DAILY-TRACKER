/**
 * HTML renderers.
 * ═══════════════════════════════════════════════════════════════════
 * Plain template functions: view model in, HTML string out. The app
 * replaces innerHTML on route changes and uses event delegation for
 * clicks. Every interpolated value goes through escapeHtml().
 */

import { escapeHtml as esc, pct, calories, dateLabel, parseTimeRange } from './format.js';
import { ICONS, statusIcon } from './icons.js';
import { ACCENTS } from '../profile.js';
import { todayISO } from '../core/datetime.js';

import { renderTabs, renderPage } from './drawer.js';
import { renderRoutine } from './screens/routine.js';
import { renderHealth } from './screens/health.js';
import { renderWorkout } from './screens/workout.js';
import { renderFood } from './screens/food.js';
import { renderNotes } from './screens/notes.js';
import { renderReminders, renderCountdown } from './screens/reminders.js';
import { renderAims } from './screens/aims.js';
import { renderDashboard } from './screens/dashboard.js';
import { renderWork } from './screens/work.js';
import { renderMaster } from './screens/master.js';

/* ── routine ──────────────────────────────────────────────────── */

/* ── health ───────────────────────────────────────────────────── */

/* ── workout ─────────────────────────────────────────────────── */

/* ── food ────────────────────────────────────────────────────── */

/* ── notes ───────────────────────────────────────────────────── */

/* ── reminders ───────────────────────────────────────────────── */

/* ── countdown ───────────────────────────────────────────────── */

/* ── aims ───────────────────────────────────────────────────── */

/* ── dashboard ───────────────────────────────────────────────── */

/* ── work ────────────────────────────────────────────────────── */

/* ── master data ─────────────────────────────────────────────── */

/* ── app shell ───────────────────────────────────────────────── */

function updateDialog(update, appVersion) {
  if (!update) return '';

  return `
    <div class="modal-backdrop" data-action="update-later"></div>
    <section class="modal" role="dialog" aria-modal="true" aria-labelledby="update-title">
      <h2 class="modal-title" id="update-title">Update available</h2>
      <p class="modal-text">Daily Tracker ${esc(update.versionName || '')} is ready to install.</p>
      <p class="modal-text muted">You are on version ${esc(appVersion || 'dev')}. Install the newer version to get the latest fixes.</p>
      ${update.notes ? `<p class="modal-text"><b>What's new:</b> ${esc(update.notes)}</p>` : ''}
      <div class="modal-actions">
        <button class="ghost" data-action="update-later">Later</button>
        <button class="drawer-btn" data-action="update-now">Update</button>
      </div>
    </section>`;
}

function updateProgressDialog(progress) {
  if (!progress) return '';

  const percent = Number(progress.percent);
  const known = Number.isFinite(percent) && percent >= 0;
  const value = known ? Math.max(0, Math.min(100, Math.round(percent))) : 0;
  const mb = (bytes) => (Number(bytes) / (1024 * 1024)).toFixed(1);
  const detail = known
    ? `${value}% · ${mb(progress.received)} / ${mb(progress.total)} MB`
    : `${mb(progress.received)} MB downloaded`;

  return `
    <div class="modal-backdrop"></div>
    <section class="modal" role="dialog" aria-modal="true" aria-labelledby="update-progress-title">
      <h2 class="modal-title" id="update-progress-title">Downloading update…</h2>
      <div class="pbar"><div class="pfill" style="width:${value}%"></div></div>
      <p class="modal-text">${detail}</p>
      <p class="modal-text muted">Keep the app open. Android will ask you to confirm the install when the download finishes.</p>
    </section>`;
}

export function renderView(routeView, route, ui = {}) {
  if (route.tab === 'health') return renderHealth(routeView.health, ui);
  if (route.tab === 'workout') return renderWorkout(routeView.workout);
  if (route.tab === 'food') return renderFood(routeView.food);
  if (route.tab === 'notes') return renderNotes(routeView.notes);
  if (route.tab === 'rem') return renderReminders(routeView.reminders, ui);
  if (route.tab === 'countdown') return renderCountdown(routeView.countdown);
  if (route.tab === 'transform') return renderAims(routeView.aims);
  if (route.tab === 'dashboard') return renderDashboard(routeView.dashboard);
  if (route.tab === 'work') return renderWork(routeView.work, ui);
  if (route.tab === 'master') return renderMaster(routeView.master, ui);
  if (route.tab === 'routine') return renderRoutine(routeView.routine);

  return `
    <h2 class="view-title">${esc(routeView.tabs.find((t) => t.active)?.label || route.tab)}</h2>
    <p class="empty">This tab moves to the new UI in a later Phase 2 slice.</p>`;
}

/* ── onboarding ─────────────────────────────────────────────── */

export function renderOnboarding(ui = {}) {
  const profile = ui.profile || {};
  const theme = ui.theme || 'dark';

  return `
    <div class="onboarding">
      <div class="card onboarding-card">
        <div class="onboarding-logo">${ICONS.calendarGrid}</div>
        <h1 class="onboarding-title">Daily Tracker</h1>
        <p class="muted onboarding-sub">A few seconds to make it yours.</p>


        <label class="field">Your name
          <input id="onboarding-name" name="name" value="${esc(profile.name || '')}"
                 placeholder="What should I call you?" maxlength="24">
        </label>

        <div class="onboarding-label">Theme</div>
        <div class="style-chips">
          <button class="style-chip ${theme === 'light' ? '' : 'active'}"
                  data-action="onboarding-theme" data-theme="dark">Dark</button>
          <button class="style-chip ${theme === 'light' ? 'active' : ''}"
                  data-action="onboarding-theme" data-theme="light">Light</button>
        </div>

        <div class="onboarding-label">Accent colour</div>
        <div class="accent-chips">
          ${ACCENTS.map(
            (accent) => `
            <button class="accent-chip ${profile.accent === accent.key ? 'active' : ''}"
                    data-action="onboarding-accent" data-accent="${accent.key}"
                    style="--chip:${accent.swatch}">
              <span></span>${accent.label}
            </button>`
          ).join('')}
        </div>

        <button class="onboarding-start" data-action="onboarding-finish">Get started</button>
        <p class="muted onboarding-note">Everything stays on your phone and can be backed up to your mail or Drive from Settings.</p>
      </div>
    </div>`;
}

function restoreDialog() {
  return `
    <div class="modal-backdrop"></div>
    <section class="modal" role="dialog" aria-modal="true" aria-labelledby="restore-title">
      <h2 class="modal-title" id="restore-title">Restore your data?</h2>
      <p class="modal-text">This looks like a fresh install. Keep your last saved data or start fresh?</p>
      <div class="modal-actions">
        <button class="ghost" data-action="restore-fresh">Start fresh</button>
        <button class="drawer-btn" data-action="restore-keep">Keep data</button>
      </div>
    </section>`;
}

/** Guided tour card: one step with Back / Next / Skip. */
function tourCard(tour) {
  if (!tour) return '';

  return `
    <div class="tour-blocker" aria-hidden="true"></div>
    <div class="tour-spotlight" aria-hidden="true"></div>
    <section class="tour-card" role="dialog" aria-live="polite" aria-label="Guided tour">
      <div class="tour-step muted">Step ${tour.index + 1} of ${tour.total}</div>
      <h2 class="tour-title">${esc(tour.title)}</h2>
      <p class="tour-text">${esc(tour.text)}</p>
      <div class="tour-actions">
        <button class="ghost" data-action="tour-skip">Skip</button>
        ${tour.index > 0 ? '<button class="ghost" data-action="tour-back">Back</button>' : ''}
        <button class="drawer-btn" data-action="tour-next">${tour.index + 1 === tour.total ? 'Done' : 'Next'}</button>
      </div>
    </section>`;
}

/** Floating command bot: a voice/text command that acts for you. */
function botWidget(ui = {}) {
  return `
    <div class="bot ${ui.botOpen ? 'open' : ''}">
      ${ui.botOpen
        ? `<div class="bot-panel">
             <div class="bot-head">
               <span>${ICONS.bot} Bot</span>
               <button class="bot-close" data-action="bot-close" aria-label="Close">×</button>
             </div>
             <div class="bot-log">${esc(ui.botLog || 'Say or type a command in English or Tamil.')}</div>
             <form class="bot-form" data-form="bot-send">
               <input name="command" placeholder="water · wake up done · 6pm market" autocomplete="off">
               <button type="submit" aria-label="Send">➤</button>
             </form>
             <button type="button" class="bot-voice" data-action="bot-voice">${ICONS.mic} Speak</button>
      <button type="button" class="bot-voice ${ui.jarvisOn ? 'on' : ''}" data-action="jarvis-toggle">${ui.jarvisOn ? '🎧 Jarvis on' : '🎧 Jarvis off'}</button>

           </div>`
        : `<span class="bot-hint">Tap &amp; speak: notes / reminders</span>`}
      <button class="bot-fab" data-action="bot-toggle" aria-label="Command bot">${ICONS.bot}</button>
    </div>`;
}

export function renderApp(routeView, route, ui = {}) {
  return `
    <div class="app">
      ${renderTabs(routeView.tabs, { ...ui, date: route.date })}
      <main class="content" data-tab="${esc(route.tab)}">
        ${ui.page ? renderPage(ui.page, ui) : renderView(routeView, route, ui)}
      </main>
    </div>
    ${botWidget(ui)}
    ${ui.restorePrompt ? restoreDialog() : ''}
    ${ui.updateProgress
      ? updateProgressDialog(ui.updateProgress)
      : updateDialog(ui.updateAvailable, ui.appVersion)}
    ${tourCard(ui.tour)}`;
}
