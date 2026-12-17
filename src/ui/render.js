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

function bar(value) {
  const width = Math.max(0, Math.min(100, Number(value) || 0));
  return `<div class="pbar"><div class="pfill" style="width:${width}%"></div></div>`;
}

function taskRow(task, date) {
  const status = task.status || '';
  const actual = parseTimeRange(task.actual || task.planned);

  return `
    <div class="task ${status ? `task-${status.toLowerCase()}` : ''}">
      <button class="task-status" data-action="cycle-status"
              data-task="${esc(task.id)}" data-date="${esc(date)}"
              data-status="${esc(status)}"
              title="${esc(task.statusLabel)}">${statusIcon(status)}</button>
      <div class="task-main">
        <div class="task-area">${esc(task.area)}</div>
        ${task.category ? `<div class="task-category">${esc(task.category)}</div>` : ''}
        ${task.planned || task.actual
          ? `<div class="task-times">
               <span class="time-tag">PLAN <b>${esc(task.planned || '—')}</b></span>
               <span class="time-tag actual">ACTUAL <b>${esc(task.actual || task.planned || '—')}</b></span>
               <button class="time-edit" data-action="edit-actual"
                       title="Edit actual time">${ICONS.pencil}</button>
             </div>
             <form class="actual-form" data-form="actual-save" data-task="${esc(task.id)}" hidden>
               <label class="mini-field">Start
                 <input name="start" type="time" value="${esc(actual.start)}"></label>
               <label class="mini-field">End
                 <input name="end" type="time" value="${esc(actual.end)}"></label>
               <button type="submit">Save &amp; shift next</button>
             </form>`
          : ''}
        ${task.reason ? `<div class="task-reason">${esc(task.reason)}</div>` : ''}
      </div>
      <span class="task-label">${esc(task.statusLabel)}</span>
    </div>`;
}

function header(view) {
  return `
    <header class="hdr">
      <div class="hdr-row">
        <span class="meta">${esc(view.label)}</span>
        ${view.abandoned
          ? `<button class="ghost" data-action="clear-abandon">↩ Undo abandon</button>`
          : `<details class="abandon-menu">
               <summary>⚠️ Abandon</summary>
               <form class="abandon-form" data-form="abandon">
                 <input name="reason" placeholder="Reason" required maxlength="200">
                 <button type="submit">Confirm</button>
               </form>
             </details>`}
      </div>
      <div class="hdr-row">
        <span class="pct">${esc(view.text)}</span>
        ${bar(view.pct)}
      </div>
      ${view.abandoned
        ? `<div class="abandon-banner">⚠️ Day abandoned${view.abandonReason ? `: ${esc(view.abandonReason)}` : ''}</div>`
        : ''}
    </header>`;
}

/* ── app bar + drawer ─────────────────────────────────────────── */

/** Static stick man drawn as plain SVG (no animation). */
function staticStickMan(mode = 'water') {
  const arms = mode === 'break'
    ? `<line x1="38" y1="34" x2="24" y2="18" /><line x1="38" y1="34" x2="52" y2="18" />`
    : `<line x1="38" y1="30" x2="55" y2="25" /><rect class="glass" x="53" y="16" width="11" height="13" rx="2" />`;

  return `
    <svg class="anim anim-static" viewBox="0 0 120 70" aria-hidden="true">
      <circle cx="38" cy="16" r="7" />
      <line x1="38" y1="23" x2="38" y2="46" />
      <line x1="38" y1="46" x2="31" y2="62" />
      <line x1="38" y1="46" x2="45" y2="62" />
      ${arms}
    </svg>`;
}

/** Preview of the popup that water and break reminders open. */
function notificationPreview(type = 'popup') {
  return `
    <div class="notif-preview panel">
      <div class="notif-preview-head">
        <span>Daily Tracker</span>
        <span>now</span>
      </div>
      <div class="notif-preview-row">
        <div class="notif-preview-text">
          <strong>💧 Water</strong>
          <span class="muted">9:00 AM · Drink water.</span>
        </div>
        ${staticStickMan('water')}
      </div>
      <div class="notif-preview-row">
        <div class="notif-preview-text">
          <strong>🧘 Break</strong>
          <span class="muted">10:00 AM · Take a 5 minute break.</span>
        </div>
        ${staticStickMan('break')}
      </div>
    </div>`;
}

/** Full-screen alarm mock, matching what the native screen shows. */
function alarmPreview() {
  return `
    <div class="alarm-mock">
      <div class="alarm-clock">09:00</div>
      <div class="alarm-card">
        <strong class="alarm-title">Water</strong>
        ${staticStickMan('water')}
        <span class="muted">Event time · 9:00 AM</span>
        <span class="muted">Drink water.</span>
        <div class="alarm-actions">
          <span class="alarm-btn primary">Remind me later</span>
          <span class="alarm-btn">Dismiss</span>
        </div>
        <div class="alarm-snooze">
          <span>5 min</span><span>10 min</span><span>15 min</span><span>30 min</span><span>Pick a time</span>
        </div>
      </div>
    </div>`;
}

export function renderTabs(
  tabs,
  {
    menuOpen = false,
    notifStatus = null,
    userName = '',
    date = '',
    appVersion = ''
  } = {}
) {
  const active = tabs.find((tab) => tab.active);
  const notifState = notifStatus ? (notifStatus.ok ? 'on' : 'issue') : '';

  return `
    <header class="appbar">
      <button class="menu-btn" data-action="toggle-menu"
              aria-label="${menuOpen ? 'Close menu' : 'Open menu'}"
              aria-expanded="${menuOpen ? 'true' : 'false'}"
              aria-controls="drawer">${ICONS.menu}</button>
      <span class="appbar-title">${active ? `${active.icon}<span>${esc(active.label)}</span>` : 'Daily Tracker'}</span>
      <input type="date" class="date-picker appbar-date" value="${esc(date)}"
             max="${esc(todayISO())}"
             data-action="change-date" aria-label="Date">
    </header>
    <div class="drawer-backdrop ${menuOpen ? 'show' : ''}" data-action="close-menu"></div>
    <aside id="drawer" class="drawer ${menuOpen ? 'open' : ''}"
           aria-label="Screens" aria-hidden="${menuOpen ? 'false' : 'true'}"
           ${menuOpen ? '' : 'inert'}>
      <div class="drawer-head">
        <span class="drawer-logo">${ICONS.calendarGrid}</span>
        <div class="drawer-head-text">
          <div class="drawer-title">${userName ? `${esc(userName.toUpperCase())}'S DAILY TRACKER` : 'DAILY TRACKER'}</div>
          <div class="muted">routine · health · work</div>
        </div>
      </div>

      <div class="drawer-pages">
        <button class="drawer-page-row" data-action="open-page" data-page="profile">
          ${ICONS.user}<span>Profile</span>
          <span class="muted drawer-summary-note">${userName ? esc(userName) : 'set up'}</span>
          ${ICONS.chevronRight}
        </button>
      </div>

      <div class="drawer-nav-box">
        <nav class="drawer-nav" role="tablist">
          ${tabs
            .map(
              (tab) => `
          <button class="tab ${tab.active ? 'active' : ''}" role="tab"
                  aria-selected="${tab.active ? 'true' : 'false'}"
                  data-action="switch-tab" data-tab="${esc(tab.key)}"
                  title="${esc(tab.label)}">${tab.icon}<span>${esc(tab.label)}</span></button>`
            )
            .join('')}
        </nav>
      </div>

      <div class="drawer-pages">
        <button class="drawer-page-row" data-action="open-page" data-page="notifications">
          ${ICONS.bell}<span>Notifications</span>
          <span class="muted drawer-summary-note">${notifState}</span>
          ${ICONS.chevronRight}
        </button>
        <button class="drawer-page-row" data-action="open-page" data-page="settings">
          ${ICONS.gear}<span>Settings</span>
          <span class="muted drawer-summary-note">${esc(appVersion || '')}</span>
          ${ICONS.chevronRight}
        </button>
      </div>
    </aside>`;
}

/* ── full-screen pages (Profile / Notifications / Settings) ──── */

function pageHead(title) {
  return `
    <div class="page-head">
      <button class="page-back" data-action="page-back" aria-label="Back">${ICONS.chevronLeft}</button>
      <h1 class="page-title">${esc(title)}</h1>
    </div>`;
}

function pageRow({ page, action, icon = '', label, value = '', danger = false, extra = '' }) {
  const nav = page
    ? `data-action="open-page" data-page="${esc(page)}"`
    : `data-action="${esc(action)}"`;

  return `
    <button class="page-row ${danger ? 'danger' : ''}" ${nav} ${extra}>
      ${icon ? `<span class="page-row-icon">${icon}</span>` : ''}
      <span class="page-row-label">${esc(label)}</span>
      ${value ? `<span class="page-row-value muted">${esc(value)}</span>` : ''}
      <span class="page-row-chevron">${ICONS.chevronRight}</span>
    </button>`;
}

function pageStaticRow(label, value = '', valueClass = 'muted') {
  return `
    <div class="page-row static">
      <span class="page-row-label">${esc(label)}</span>
      <span class="page-row-value ${valueClass}">${esc(value)}</span>
    </div>`;
}

/**
 * One full-screen page. `page` is "section" or "section/screen":
 *   profile · profile/name · profile/google · profile/theme · profile/accent
 *   notifications · notifications/style
 *   settings · settings/backup
 */
export function renderPage(page, ui = {}) {
  const [section, screen = ''] = String(page || '').split('/');

  if (section === 'profile') {
    const accent = ACCENTS.find((item) => item.key === ui.accent) || ACCENTS[0];

    if (!screen) {
      return `
        ${pageHead('Profile')}
        <div class="page-box">
          ${pageRow({ page: 'profile/name', icon: ICONS.user, label: 'Name', value: ui.userName || 'not set' })}
          ${pageRow({ page: 'profile/google', icon: ICONS.google, label: 'Google account', value: ui.cloudEmail || 'not connected' })}
          ${pageRow({ page: 'profile/theme', icon: ICONS.smile, label: 'Theme', value: ui.theme === 'light' ? 'Light' : 'Dark' })}
          ${pageRow({ page: 'profile/accent', icon: ICONS.leaf, label: 'Accent colour', value: accent.label })}
        </div>`;
    }

    if (screen === 'name') {
      return `
        ${pageHead('Name')}
        <div class="page-box">
          <form class="page-form" data-form="profile-save">
            <label class="field">Your name
              <input name="name" value="${esc(ui.userName || '')}" placeholder="Your name" maxlength="24">
            </label>
            <button type="submit" class="drawer-btn">Save name</button>
          </form>
        </div>`;
    }

    if (screen === 'google') {
      return `
        ${pageHead('Google account')}
        <div class="page-box">
          ${pageStaticRow('Status', ui.cloudEmail || 'not connected', ui.cloudEmail ? 'ok' : 'muted')}
          <button class="drawer-btn" data-action="google-signin">Connect Google</button>
          <button class="drawer-btn" data-action="cloud-sync">Sync to cloud</button>
          <button class="drawer-btn" data-action="cloud-restore">Restore from cloud</button>
          <p class="muted">Sign in once with Google and the backup follows your account to any device.</p>
        </div>`;
    }

    if (screen === 'theme') {
      return `
        ${pageHead('Theme')}
        <div class="page-box">
          <div class="style-chips">
            <button class="style-chip ${ui.theme !== 'light' ? 'active' : ''}"
                    data-action="theme-choice" data-theme="dark">Dark</button>
            <button class="style-chip ${ui.theme === 'light' ? 'active' : ''}"
                    data-action="theme-choice" data-theme="light">Light</button>
          </div>
        </div>`;
    }

    if (screen === 'accent') {
      return `
        ${pageHead('Accent colour')}
        <div class="page-box">
          <div class="accent-chips">
            ${ACCENTS.map(
              (item) => `
              <button class="accent-chip ${ui.accent === item.key ? 'active' : ''}"
                      data-action="accent-choice" data-accent="${item.key}"
                      style="--chip:${item.swatch}">
                <span></span>${item.label}
              </button>`
            ).join('')}
          </div>
        </div>`;
    }
  }

  if (section === 'notifications') {
    if (!screen) {
      const status = ui.notifStatus;
      return `
        ${pageHead('Notifications')}
        <div class="page-box">
          ${status && status.counts
            ? `<div class="count-chips">
                 <span class="count-chip alarm">Alarm <b>${status.counts.alarm}</b></span>
                 <span class="count-chip onscreen">On-screen <b>${status.counts.onscreen}</b></span>
                 <span class="count-chip popup">Pop-up <b>${status.counts.popup}</b></span>
               </div>`
            : pageStaticRow('Status', status ? status.message : 'not checked yet', status ? (status.ok ? 'ok' : 'bad') : 'muted')}

          <details class="alarm-types">
            <summary>Alarm types</summary>
            <div class="alarm-type-list">
              <div class="alarm-type alarm">
                <span class="alarm-dot"></span>
                <div class="alarm-type-text"><strong>Alarm</strong>
                  <span class="muted">Reminders · full-screen ringing alarm</span></div>
                <b>${(status && status.counts && status.counts.alarm) || 0}</b>
              </div>
              <div class="alarm-type onscreen">
                <span class="alarm-dot"></span>
                <div class="alarm-type-text"><strong>On-screen</strong>
                  <span class="muted">Health · water and break reminders</span></div>
                <b>${(status && status.counts && status.counts.onscreen) || 0}</b>
              </div>
              <div class="alarm-type popup">
                <span class="alarm-dot"></span>
                <div class="alarm-type-text"><strong>Pop-up</strong>
                  <span class="muted">To Do · tasks and events</span></div>
                <b>${(status && status.counts && status.counts.popup) || 0}</b>
              </div>
            </div>
          </details>

          <h3 class="setting-head">Current permissions</h3>
          ${ui.permissions
            ? `<div class="perm-list">
                 ${[
                   ['notifications', 'Notifications', ui.permissions.notifications],
                   ['exactAlarm', 'Alarms & reminders', ui.permissions.exactAlarm],
                   ['fullScreen', 'Full-screen alarms', ui.permissions.fullScreen],
                   ['overlay', 'Display over other apps', ui.permissions.overlay]
                 ]
                   .map(
                     ([which, label, ok]) => `
                   <button class="perm-row" data-action="permission-open" data-which="${which}">
                     <span class="perm-dot ${ok ? 'on' : 'off'}"></span>
                     <span>${label}</span>
                     <span class="muted">${ok ? 'allowed' : 'not allowed'}</span>
                   </button>`
                   )
                   .join('')}
               </div>`
            : '<button class="drawer-btn" data-action="permission-check">Check permissions</button>'}

          <h3 class="setting-head">Notification type</h3>
          <div class="style-chips">
            <button class="style-chip ${ui.notifType === 'animation' ? '' : 'active'}" data-action="notif-type" data-type="popup">Popup</button>
            <button class="style-chip ${ui.notifType === 'animation' ? 'active' : ''}" data-action="notif-type" data-type="animation">Animation</button>
          </div>
          ${pageRow({ page: 'notifications/style', icon: ICONS.clock, label: 'Preview', value: ui.notifType === 'animation' ? 'Animation' : 'Popup' })}
          <h3 class="setting-head">Test</h3>
          <div class="test-actions">
            <button class="drawer-btn" data-action="test-notification">Test popup</button>
            <button class="drawer-btn" data-action="test-alarm">Test animation</button>
          </div>
        </div>`;
    }

    if (screen === 'style') {
      return `
        ${pageHead('Notification style')}
        <div class="page-box">
          <p class="muted">Water and break reminders open the full-screen popup with a stick man and a single notification tone.</p>
          ${ui.notifType === 'animation' ? alarmPreview() : notificationPreview()}
          <button class="drawer-btn" data-action="test-notification">Test popup</button>
          <button class="drawer-btn" data-action="test-alarm">Test animation</button>
        </div>`;
    }
  }

  if (section === 'settings') {
    if (!screen) {
      return `
        ${pageHead('Settings')}
        <div class="page-box">
          ${pageRow({
            action: 'check-updates',
            icon: ICONS.clock,
            label: 'Check updates',
            value: ui.updateStatus ? ui.updateStatus.message : ''
          })}
          ${pageRow({ action: 'test-alarm', icon: ICONS.countdown, label: 'Test alarm' })}
          ${pageRow({ action: 'pin-widget', icon: ICONS.notes, label: 'Add notes widget' })}
          ${pageRow({ page: 'settings/backup', icon: ICONS.work, label: 'Backup' })}
          ${pageStaticRow('Version', ui.appVersion || 'dev')}
        </div>`;
    }

    if (screen === 'backup') {
      return `
        ${pageHead('Backup')}
        <div class="page-box">
          <button class="drawer-btn" data-action="backup-save">Save backup now</button>
          <button class="drawer-btn" data-action="backup-share">Share backup (mail / Drive)</button>
          <button class="drawer-btn" data-action="backup-restore">Restore backup</button>
          <p class="muted">A backup is saved to Downloads whenever the app closes. Share it to your mail or Drive to keep a cloud copy; after a reinstall, restore it here.</p>
        </div>`;
    }
  }

  return '';
}

/* ── routine ──────────────────────────────────────────────────── */

export function renderRoutine(view) {
  const sections = view.sections
    .filter((section) => section.tasks.length)
    .map(
      (section) => `
      <section class="card routine-section section-${section.key}">
        <h2 class="section-title">${section.label} <span class="muted">${section.tasks.length}</span></h2>
        ${section.tasks.map((task) => taskRow(task, view.header.date)).join('')}
      </section>`
    )
    .join('');

  return `
    ${header(view.header)}
    ${sections || '<p class="empty">No tasks for this day.</p>'}`;
}

/* ── health ───────────────────────────────────────────────────── */

function hourOptions(min, max, selected) {
  return Array.from({ length: max - min + 1 }, (_, index) => {
    const hour = min + index;
    const label = hour === 24 ? '12 am' : `${hour % 12 || 12} ${hour < 12 ? 'am' : 'pm'}`;
    return `<option value="${hour}" ${Number(selected) === hour ? 'selected' : ''}>${label}</option>`;
  }).join('');
}

function intervalParts(minutes) {
  const value = Math.max(5, Number(minutes) || 60);
  if (value >= 60 && value % 60 === 0) return { value: value / 60, unit: 'hour' };
  return { value, unit: 'min' };
}

function healthEditForm(habit) {
  const isTime = habit.kind === 'time';
  const interval = intervalParts(habit.interval);
  const formName = habit.custom ? 'health-custom-save' : isTime ? 'health-window-save' : 'health-count-save';

  return `
    <form class="health-edit" data-form="${formName}" data-key="${esc(habit.key)}">
      ${habit.custom
        ? `<label class="mini-field">Title
             <input name="title" value="${esc(habit.label)}" maxlength="40" required></label>`
        : ''}
      ${isTime
        ? `<div class="health-edit-row">
             <label class="mini-field">From
               <select name="start">${hourOptions(0, 23, habit.window.start)}</select></label>
             <label class="mini-field">To
               <select name="end">${hourOptions(1, 24, habit.window.end)}</select></label>
           </div>
           <div class="health-edit-row">
             <label class="mini-field">Every
               <input name="interval" type="number" min="1" max="720" value="${interval.value}"></label>
             <label class="mini-field">Unit
               <select name="interval_unit">
                 <option value="min" ${interval.unit === 'min' ? 'selected' : ''}>minute</option>
                 <option value="hour" ${interval.unit === 'hour' ? 'selected' : ''}>hour</option>
               </select></label>
           </div>`
        : `<div class="health-edit-row">
             <label class="mini-field">Slots
               <input name="count" type="number" min="1" max="48" value="${habit.target}"></label>
           </div>`}
      <div class="health-edit-actions">
        <button type="submit">Save</button>
        <button type="button" class="ghost" data-action="health-edit-cancel">Cancel</button>
        ${habit.custom
          ? `<button type="button" class="danger-btn" data-action="health-custom-delete" data-id="${esc(habit.key)}">Delete</button>`
          : ''}
      </div>
    </form>`;
}

function renderHabit(habit, ui) {
  const editing = ui.healthEdit === habit.key;

  return `
    <section class="card habit-card habit-${esc(habit.key)}">
      <div class="habit">
        <div class="habit-body">
          <div class="habit-head-box">
            <div class="habit-top">
              <span class="habit-icon">${habit.icon}</span>
              <span class="habit-title">${esc(habit.label)}</span>
              <span class="habit-right">
                <span class="muted">${habit.value} / ${habit.target}</span>
                <button type="button" class="habit-edit" data-action="health-edit"
                        data-key="${esc(habit.key)}" data-label="${esc(habit.label)}"
                        aria-label="Edit ${esc(habit.label)}">${ICONS.pencil}</button>
                <button type="button" class="habit-edit danger" data-action="health-delete"
                        data-key="${esc(habit.key)}" data-label="${esc(habit.label)}"
                        data-custom="${habit.custom ? '1' : '0'}"
                        aria-label="Delete ${esc(habit.label)}">${ICONS.cross}</button>
              </span>
            </div>
            ${habit.hint ? `<span class="habit-hint muted">${esc(habit.hint)}</span>` : ''}
          </div>
          ${bar(habit.pct)}
          ${editing ? healthEditForm(habit) : ''}
          <div class="health-grid" role="group" aria-label="${esc(habit.label)}">
            ${habit.grid
              .map(
                (cell) => `
              <button class="health-slot ${cell.on ? 'on' : 'off'}" data-action="health-slot"
                      data-key="${esc(habit.key)}" data-slot="${cell.slot}"
                      aria-pressed="${cell.on ? 'true' : 'false'}"
                      aria-label="${esc(habit.label)} ${cell.time} ${cell.on ? 'done' : 'not done'}">
                ${cell.time ? `<span class="slot-time">${cell.time}</span>` : ''}
                ${cell.sub ? `<span class="slot-sub">${cell.sub}</span>` : ''}
              </button>`
              )
              .join('')}
          </div>
        </div>
      </div>
    </section>`;
}

export function renderHealth(view, ui = {}) {
  return `
    ${view.habits.map((habit) => renderHabit(habit, ui)).join('')}
    <section class="card habit-card habit-custom-add">
      <h2>Add section</h2>
      <form class="health-edit" data-form="health-custom-add">
        <label class="mini-field">Title
          <input name="title" placeholder="e.g. Stretch" maxlength="40" required></label>
        <div class="health-edit-row">
          <label class="mini-field">From
            <select name="start">${hourOptions(0, 23, view.defaultWindow.start)}</select></label>
          <label class="mini-field">To
            <select name="end">${hourOptions(1, 24, view.defaultWindow.end)}</select></label>
        </div>
        <div class="health-edit-row">
          <label class="mini-field">Every
            <input name="interval" type="number" min="1" max="720" value="1"></label>
          <label class="mini-field">Unit
            <select name="interval_unit">
              <option value="min">minute</option>
              <option value="hour" selected>hour</option>
            </select></label>
        </div>
        <button type="submit">Add section</button>
        <p class="muted">An icon is picked at random.</p>
      </form>
      ${view.hidden && view.hidden.length
        ? `<div class="hidden-sections">
             <span class="muted">Hidden sections</span>
             ${view.hidden
               .map(
                 (item) => `
               <button type="button" class="hidden-chip" data-action="health-restore" data-key="${esc(item.key)}">
                 ＋ ${esc(item.label)}
               </button>`
               )
               .join('')}
           </div>`
        : ''}
    </section>`;
}

/* ── workout ─────────────────────────────────────────────────── */

export function renderWorkout(view) {
  const activity = view.activity
    .map(
      (item) => `
      <label class="field">
        <span>${esc(item.label)}</span>
        <input name="${esc(item.key)}" type="number" min="0" step="1" value="${Number(item.value) || 0}">
      </label>`
    )
    .join('');

  const steps = view.steps || { phone: 0, watch: 0, total: 0 };

  const groupCard = (group) => {
    const list = (items) =>
      items.length
        ? items.map((task) => taskRow(task, view.date)).join('')
        : '<p class="muted">Nothing.</p>';

    return `
      <section class="card">
        <h2>${esc(group.label)}</h2>
        <h3 class="sub-title">Morning · till 12 PM</h3>
        ${list(group.morning)}
        <h3 class="sub-title">Afternoon · 12 PM – 12 AM</h3>
        ${list(group.afternoon)}
      </section>`;
  };

  return `
    <section class="card">
      <div class="card-head">
        <h2>Activity <span class="muted">· ${view.burned} cal done</span></h2>
        <button type="submit" form="activity-form" class="head-btn">Save</button>
      </div>
      <form id="activity-form" class="activity-form" data-form="activity-save">
        <div class="steps-row">
          <div class="steps-field">
            <span class="steps-label">Phone steps
              <button type="button" class="steps-auto" data-action="steps-auto">Auto</button>
            </span>
            <input name="steps_phone" type="number" min="0" step="1" readonly value="${Number(steps.phone) || 0}">
          </div>
          <label class="field">Watch / other
            <input name="steps_watch" type="number" min="0" step="1" value="${Number(steps.watch) || 0}">
          </label>
          <label class="field">Total
            <input name="steps_total" type="number" readonly value="${Number(steps.total) || 0}">
          </label>
        </div>
        ${activity}
      </form>
    </section>
    ${view.groups.map(groupCard).join('')}`;
}

/* ── food ────────────────────────────────────────────────────── */

export function renderFood(view) {
  const mealBlock = (meal) => `
    <div class="meal-block">
      <h3 class="meal-title">${esc(meal.meal)}
        <span class="muted">${meal.totals.calories} cal · ${meal.totals.protein} g</span></h3>
      ${meal.items.length
        ? meal.items
            .map(
              (item) => `
        <div class="food-item">
          <div class="food-main">
            <strong>${esc(item.main_food || '(no main)')}</strong>
            ${item.main_qty !== 1 ? ` × ${item.main_qty}` : ''}
            ${item.kolambu ? `<span class="muted"> · ${esc(item.kolambu)}</span>` : ''}
            ${item.side1 ? `<span class="muted"> · ${esc(item.side1)}</span>` : ''}
            ${item.side2 ? `<span class="muted"> · ${esc(item.side2)}</span>` : ''}
            <div class="muted">
              ${item.time ? `${esc(item.time)} · ` : ''}${calories(item.calories)} cal · ${item.protein} g
            </div>
          </div>
          <button class="note-delete" data-action="food-delete" data-id="${esc(item.id)}"
                  title="Delete entry">×</button>
        </div>`
            )
            .join('')
        : '<p class="muted">Nothing logged.</p>'}
      <form class="food-add" data-form="food-add" data-meal="${esc(meal.meal)}">
        ${meal.options.length
          ? `<select name="food">${meal.options
              .map((option) => `<option value="${esc(option.name)}">${esc(option.name)} · ${esc(option.slot)}</option>`)
              .join('')}</select>
             <input name="qty" type="number" min="0.5" step="0.5" value="1" aria-label="Quantity">
             <button type="submit">+</button>`
          : '<span class="muted">No foods for this meal.</span>'}
      </form>
    </div>`;

  const sections = (view.sections || [])
    .map(
      (section) => `
      <section class="card food-section food-section-${esc(section.key)}">
        <h2 class="section-title">${esc(section.label)}
          <span class="muted">${section.totals.calories} cal</span></h2>
        ${section.meals.map(mealBlock).join('')}
      </section>`
    )
    .join('');

  const n = view.nutrition;
  const status = view.empty
    ? '<p class="muted">No food or nutrition record for this day.</p>'
    : `<p class="status-line">${esc(n.status)}</p>`;

  return `
    <section class="card">
      <h2>Nutrition ${n.source === 'computed' ? '<span class="muted">(computed)</span>' : ''}</h2>
      <div class="dash-grid">
        <div class="stat"><span class="stat-value">${calories(n.consumed)}</span><span class="muted">food</span></div>
        <div class="stat"><span class="stat-value">${calories(n.target)}</span><span class="muted">target</span></div>
        <div class="stat"><span class="stat-value">${calories(n.foodDeficit)}</span><span class="muted">food deficit</span></div>
        <div class="stat"><span class="stat-value">${calories(n.workoutBurn)}</span><span class="muted">workout</span></div>
        <div class="stat"><span class="stat-value">${calories(n.watchBurn)}</span><span class="muted">watch</span></div>
        <div class="stat"><span class="stat-value">${calories(n.deficit)}</span><span class="muted">total deficit</span></div>
      </div>
      ${status}
    </section>
    ${sections}`;
}

/* ── notes ───────────────────────────────────────────────────── */

export function renderNotes(view) {
  const categories = view.categories
    .map(
      (category) => `
      <section class="card note-category note-cat-${esc(category.key)}">
        <h2>${esc(category.label)} <span class="muted">${category.progress.done}/${category.progress.total}</span>
          <span class="note-arrows">
            <button type="button" data-action="notes-prev" aria-label="Previous notes section">${ICONS.chevronLeft}</button>
            <button type="button" data-action="notes-next" aria-label="Next notes section">${ICONS.chevronRight}</button>
          </span>
        </h2>
        <form class="note-add" data-form="note-add" data-category="${esc(category.key)}">
          <input name="text" placeholder="Add to ${esc(category.label)}" maxlength="300">
          <button type="submit">+</button>
        </form>
        ${category.items.length
          ? category.items
              .map(
                (item, position) => `
          <div class="note ${item.status ? `note-${item.status}` : ''}">
            <button class="note-status" data-action="note-toggle"
                    data-category="${esc(category.key)}" data-position="${position}"
                    title="Cycle status">${statusIcon(item.status)}</button>
            <input class="note-text" value="${esc(item.text)}"
                   data-action="note-edit"
                   data-category="${esc(category.key)}" data-position="${position}"
                   aria-label="${esc(category.label)} item ${position + 1}">
            <button class="note-delete" data-action="note-delete"
                    data-category="${esc(category.key)}" data-position="${position}"
                    title="Delete">×</button>
          </div>`
              )
              .join('')
          : '<p class="muted">Nothing yet.</p>'}
      </section>`
    )
    .join('');

  const history = view.recent
    .map(
      (day) => `
      <details class="history-day" ${day.date === view.date ? 'open' : ''}>
        <summary>${esc(day.label)} <span class="muted">${day.total}</span></summary>
        ${day.items.length
          ? day.items
              .map(
                (item) => `
            <div class="history-note note-cat-${esc(item.category)}">
              <span class="history-text">${esc(item.text)}</span>
            </div>`
              )
              .join('')
          : '<p class="muted">Nothing.</p>'}
      </details>`
    )
    .join('');

  return `
    <div class="notes-carousel"><div class="notes-track">${categories}</div></div>
    <section class="card notes-history">
      <h2>Last 7 days <span class="muted">review</span></h2>
      ${history}
    </section>`;
}

/* ── reminders ───────────────────────────────────────────────── */

function reminderFields(item = {}, id = '', formId = '') {
  return `
    <form class="rem-form" ${formId ? `id="${formId}"` : ''} data-form="calendar-save"
          ${id ? `data-id="${esc(id)}"` : ''}>
      <div class="form-grid">
        <label class="field full">Title
          <input name="title" value="${esc(item.title || '')}" placeholder="What is it?" required maxlength="120">
        </label>
        <div class="field-pair">
          <label class="field">Date
            <input name="date" type="date" value="${esc(item.date || '')}">
          </label>
          <label class="field">Time
            <input name="time" type="time" value="${esc(parseTimeRange(item.time).start)}">
          </label>
        </div>
        <label class="field">Category
          <select name="type">
            ${['reminder', 'birthday', 'anniversary']
              .map((type) => `<option value="${type}" ${item.type === type ? 'selected' : ''}>${type}</option>`)
              .join('')}
          </select>
        </label>
        <label class="field full">Notes
          <input name="notes" value="${esc(item.notes || '')}" placeholder="Notes" maxlength="300">
        </label>
      </div>
      <div class="rem-options">
        <span class="muted">Choose one or more:</span>
        <label class="check">
          <input type="checkbox" name="remind_opt" value="before" checked>
          Remind me before
          <input class="inline-num" name="remind_min" type="number" min="0" step="1" value="${item.remind_min ?? 15}"> minutes
        </label>
        <label class="check">
          <input type="checkbox" name="remind_opt" value="morning">
          Remind me in the morning (8:00 am fixed)
        </label>
        <label class="check">
          <input type="checkbox" name="remind_opt" value="prevnight">
          Remind me one day before, at night (8:00 pm)
        </label>
        <label class="check">
          <input type="checkbox" name="remind_opt" value="custom">
          Remind me at a custom date &amp; time
          <span class="custom-remind">
            <input name="custom_date" type="date" aria-label="Custom reminder date">
            <input name="custom_time" type="time" aria-label="Custom reminder time">
          </span>
        </label>
      </div>
    </form>`;
}

export function renderReminders(view, ui = {}) {
  const fields = (item, id) => reminderFields(item, id);
  const voiceLanguage = ui.voiceLanguage || 'en-IN';
  const voiceLine = ui.voiceStatus
    ? esc(ui.voiceStatus)
    : 'Say e.g. “remind me at 6 pm to go to market” or “6 maniku market poganum nyabaga paduthu”.';

  const row = (item) => `
    <div class="reminder">
      <span class="reminder-icon">${item.icon}</span>
      <div class="reminder-main">
        <div><strong>${esc(item.title)}</strong></div>
        <div class="muted">${esc(item.label)}${item.time ? ` · ${esc(item.time)}` : ''}${item.month && item.day ? ` · every ${item.day}/${item.month}` : ''}</div>
        ${item.notes ? `<div class="muted">${esc(item.notes)}</div>` : ''}
        <div class="row-actions">
          <span class="reminder-distance ${item.days !== null && item.days < 0 ? 'past' : ''}">${esc(item.distance)}</span>
          <button data-action="calendar-delete" data-id="${esc(item.id)}">🗑 Delete</button>
        </div>
        <details class="inline-edit">
          <summary>Edit</summary>
          ${fields(item, item.id)}
        </details>
      </div>
    </div>`;

  return `
    <section class="card">
      <div class="card-head">
        <h2>Add reminder</h2>
        <button type="submit" form="reminder-add" class="head-btn">Save</button>
      </div>
      <div class="voice-bar">
        <button type="button" class="voice-btn" data-action="voice-reminder">${ICONS.mic} Speak</button>
        <select class="voice-lang" data-action="voice-language" aria-label="Voice language">
          <option value="en-IN" ${voiceLanguage === 'en-IN' ? 'selected' : ''}>English</option>
          <option value="ta-IN" ${voiceLanguage === 'ta-IN' ? 'selected' : ''}>தமிழ்</option>
        </select>
      </div>
      <p class="voice-preview ${ui.voiceStatus ? '' : 'muted'}">${voiceLine}</p>
      ${reminderFields(ui.voiceDraft || {}, '', 'reminder-add')}
    </section>
    <section class="card">
      <h2>Upcoming</h2>
      ${view.upcoming.length ? view.upcoming.map(row).join('') : '<p class="muted">Nothing upcoming.</p>'}
    </section>
    ${view.past.length
      ? `<section class="card"><h2>Past</h2>${view.past.map(row).join('')}</section>`
      : ''}`;
}

/* ── countdown ───────────────────────────────────────────────── */

export function renderCountdown(view) {
  const card = (item) => `
    <div class="countdown ${item.past ? 'countdown-past' : ''}">
      <span class="countdown-emoji">${esc(item.emoji || '⏳')}</span>
      <div class="countdown-main">
        <div class="countdown-title">${esc(item.title)}</div>
        <div class="muted">${esc(item.label)}${item.status ? ` · ${esc(item.status)}` : ''}</div>
        ${item.notes ? `<div class="muted">${esc(item.notes)}</div>` : ''}
        <div class="row-actions">
          <button data-action="countdown-status" data-id="${esc(item.id)}"
                  data-status="${item.status === 'done' ? 'active' : 'done'}">
            ${item.status === 'done' ? '↩ Reopen' : '✓ Done'}
          </button>
          <button data-action="countdown-delete" data-id="${esc(item.id)}">🗑 Delete</button>
        </div>
        <details class="inline-edit">
          <summary>Edit</summary>
          <form class="cd-form" data-form="countdown-save" data-id="${esc(item.id)}">
            <label class="field">Title
              <input name="title" value="${esc(item.title)}" placeholder="Title" required maxlength="120"></label>
            <label class="field">Date
              <input name="deadline" type="date" value="${esc(item.deadline || '')}"></label>
            <label class="field">Notes
              <input name="notes" value="${esc(item.notes)}" placeholder="Notes" maxlength="300"></label>
            <button type="submit">Save</button>
          </form>
        </details>
      </div>
      <div class="countdown-days">
        <span class="countdown-number">${item.daysLeft === null ? '—' : Math.abs(item.daysLeft)}</span>
        <span class="muted">${item.daysLeft === null ? 'no date' : item.past ? 'days ago' : 'days left'}</span>
      </div>
    </div>`;

  return `
    <section class="card">
      <div class="card-head">
        <h2>Add countdown</h2>
        <button type="submit" form="countdown-add" class="head-btn">Add</button>
      </div>
      <form id="countdown-add" class="cd-form" data-form="countdown-save">
        <label class="field">Title
          <input name="title" placeholder="Title" required maxlength="120"></label>
        <label class="field">Date
          <input name="deadline" type="date"></label>
        <label class="field">Notes
          <input name="notes" placeholder="Notes" maxlength="300"></label>
      </form>
    </section>
    <section class="card">
      ${view.countdowns.length
        ? view.countdowns.map(card).join('')
        : '<p class="muted">No countdowns.</p>'}
    </section>`;
}

/* ── aims ───────────────────────────────────────────────────── */

export function renderAims(view) {
  const entryRow = (entry) => `
    <li class="aim-entry">
      <span class="muted">${esc(entry.date)}</span>
      <span class="aim-entry-text">${esc(entry.text || entry.type)}</span>
      <button class="note-delete" data-action="aim-entry-delete" data-id="${esc(entry.id)}"
              title="Delete entry">×</button>
    </li>`;

  const card = (aim) => `
    <section class="card aim">
      <div class="aim-head">
        <span class="countdown-emoji">${esc(aim.emoji || '🎯')}</span>
        <div>
          <div class="countdown-title">${esc(aim.title)}</div>
          <div class="muted">
            ${aim.countdown_title
              ? `⏳ ${esc(aim.countdown_title)}${aim.countdown_deadline ? ` · ${esc(dateLabel(aim.countdown_deadline))}` : ''}`
              : aim.countdown_deadline
                ? `⏳ ${esc(dateLabel(aim.countdown_deadline))}`
                : 'no countdown'}
            ${aim.startLabel ? ` · started ${esc(aim.startLabel)}` : ''}
          </div>
        </div>
        <span class="badge">${aim.entryCount}</span>
      </div>
      ${aim.notes ? `<p class="muted">${esc(aim.notes)}</p>` : ''}
      <ul class="aim-entries">
        ${aim.entries.length
          ? aim.entries.map(entryRow).join('')
          : '<li class="muted">No entries yet.</li>'}
      </ul>
      <form class="inline-edit" data-form="aim-entry-add" data-aim="${esc(aim.id)}">
        <input name="date" type="date" value="${esc(view.date)}" required>
        <select name="type">
          <option value="step">step</option>
          <option value="note">note</option>
        </select>
        <input name="text" placeholder="Entry" required maxlength="200">
        <button type="submit">+</button>
      </form>
      <details class="inline-edit">
        <summary>Edit aim</summary>
        <form data-form="aim-save" data-id="${esc(aim.id)}">
          <input name="title" value="${esc(aim.title)}" placeholder="Title" required maxlength="120">
          <input name="notes" value="${esc(aim.notes)}" placeholder="Notes" maxlength="300">
          <input name="start_date" type="date" value="${esc(aim.start_date || '')}">
          <button type="submit">Save</button>
        </form>
      </details>
      <div class="row-actions">
        <button data-action="aim-delete" data-id="${esc(aim.id)}">🗑 Delete aim</button>
      </div>
    </section>`;

  return `
    ${view.aims.length ? view.aims.map(card).join('') : '<p class="empty">No aims.</p>'}
    <section class="card">
      <h2>Add aim</h2>
      <form class="inline-edit" data-form="aim-save">
        <input name="title" placeholder="Title" required maxlength="120">
        <input name="notes" placeholder="Notes" maxlength="300">
        <input name="start_date" type="date" value="${esc(view.date)}">
        <button type="submit">Add</button>
      </form>
    </section>`;
}

function dateLabelShort(iso) {
  return String(iso || '');
}

/* ── dashboard ───────────────────────────────────────────────── */

function heatColor(value) {
  const p = Math.max(0, Math.min(100, Number(value) || 0));
  // Heat map: deep red at 0%, green at 100%.
  return `hsl(${Math.round(p * 1.2)} 60% 38%)`;
}

export function renderDashboard(view) {
  const month = view.month;
  const stats = month.stats;
  const dayLabel = (day) => (day ? `${day.day} ${month.label.split(' ')[0]}` : '—');

  const cells = [];
  for (let i = 0; i < month.firstDow; i++) cells.push('<span class="heat-cell empty"></span>');
  for (const day of month.days) {
    // Read-only: the calendar shows the month's heat, it never
    // changes the selected date.
    const state = day.future ? 'future' : day.pct === null ? 'none' : '';
    const heat = state === '' ? `style="--heat:${heatColor(day.pct)}"` : '';
    cells.push(`
      <span class="heat-cell ${state}" ${heat}
            title="${esc(day.date)}${day.future ? ' · upcoming' : day.pct === null ? ' · not reported' : ` · ${day.pct}%`}">${day.day}</span>`);
  }

  return `
    <section class="card dash-today">
      <h2>Today · ${esc(view.today.label)}</h2>
      <div class="hdr-row">
        <span class="pct">${esc(view.today.text)}</span>
        ${bar(view.today.pct)}
      </div>
    </section>
    <section class="card">
      <div class="card-head">
        <h2>Calendar</h2>
        <input type="month" class="date-picker month-picker" value="${esc(month.key)}"
               data-action="dash-month" aria-label="Month">
      </div>
      <div class="heat-calendar">
        <div class="heat-head">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((letter) => `<span>${letter}</span>`).join('')}</div>
        <div class="heat-grid">${cells.join('')}</div>
      </div>
    </section>
    <section class="card">
      <h2>${esc(month.label)} <span class="muted">summary</span></h2>
      <div class="dash-grid month-stats">
        <div class="stat"><span class="stat-value">${stats.tracked}</span><span class="muted">days tracked</span></div>
        <div class="stat"><span class="stat-value">${stats.untracked}</span><span class="muted">days untracked</span></div>
        <div class="stat"><span class="stat-value">${stats.completion}%</span><span class="muted">completion</span></div>
        <div class="stat"><span class="stat-value">${stats.avgDone}</span><span class="muted">avg tasks / day</span></div>
      </div>
      <p class="muted month-summary">
        ${stats.peak ? `Peaked on ${esc(dayLabel(stats.peak))} (${stats.peak.pct}%)` : 'No data yet'}${stats.weak ? ` · improve around ${esc(dayLabel(stats.weak))} (${stats.weak.pct}%)` : ''}
      </p>
    </section>`;
}

/* ── work ────────────────────────────────────────────────────── */

function workField(label, name, value, type = 'text') {
  return `
    <label class="field">
      <span>${label}</span>
      <input name="${name}" type="${type}" value="${esc(value ?? '')}">
    </label>`;
}

export function renderWork(view, ui = {}) {
  const active = ui.workView || 'today';
  const d = view.day;

  const segments = [
    ['today', 'Today'], ['week', 'Week'], ['month', 'Month'],
    ['edit', 'Edit'], ['plan', 'Plan']
  ]
    .map(
      ([key, label]) => `
      <button class="segment ${active === key ? 'active' : ''}"
              data-action="work-view" data-view="${key}">${label}</button>`
    )
    .join('');

  const statusBadge = (item) =>
    `<span class="work-status work-status-${esc(item.status)}">${esc(item.status)}</span>`;

  const readRow = (item, index) => `
    <tr class="${item.done ? 'done' : ''} ${item.date === view.today ? 'today' : ''}">
      <td class="row-num">${index + 1}</td>
      <td class="nowrap">${esc(item.date)}</td>
      <td>${esc(item.day_name || '')}</td>
      <td>${esc(item.planned) || '—'}</td>
      <td>${esc(item.actual) || '—'}</td>
      <td>${esc(item.additional_report || '')}</td>
      <td>${esc(item.notes || '')}</td>
      <td>${statusBadge(item)}</td>
    </tr>`;

  const reportSelect = (field, value) => {
    const options = view.reportOptions || [];
    const all = value && !options.includes(value) ? [...options, value] : options;
    return `
      <select class="w-report" data-field="${field}">
        <option value=""></option>
        ${all
          .map((name) => `<option value="${esc(name)}" ${name === value ? 'selected' : ''}>${esc(name)}</option>`)
          .join('')}
      </select>`;
  };

  const editRow = (item, index, { plan = false } = {}) => `
    <tr data-date="${esc(item.date)}" class="work-edit-row ${item.date === view.today ? 'today' : ''}">
      <td class="row-num">${index + 1}</td>
      <td class="nowrap">${esc(item.date)}</td>
      <td>${esc(item.day_name || '')}</td>
      <td>${reportSelect('planned_report', item.planned_report)}</td>
      <td>${reportSelect('actual_report', item.actual_report)}</td>
      <td><input class="w-report" data-field="additional_report" value="${esc(item.additional_report || '')}"></td>
      <td><input class="w-report" data-field="notes" value="${esc(item.notes || '')}"></td>
      <td>${statusBadge(item)}</td>
    </tr>`;

  const table = (days, { editable = false, plan = false } = {}) =>
    days.length
      ? `<p class="scroll-legend">↔ Scroll right to see the full data</p>
         <div class="work-grid-wrap">
           <table class="work-grid">
             <thead>
               <tr>
                 <th>#</th><th>Date</th><th>Day</th><th>Planned</th><th>Actual</th>
                 <th>Additional</th><th>Notes</th><th>Status</th>
               </tr>
             </thead>
             <tbody>
               ${days.map((item, index) => editable ? editRow(item, index, { plan }) : readRow(item, index)).join('')}
             </tbody>
           </table>
         </div>`
      : '<p class="muted">No work days.</p>';

  const reportOptions = `
    <datalist id="work-reports">
      ${(view.reportOptions || []).map((option) => `<option value="${esc(option)}"></option>`).join('')}
    </datalist>`;

  const editor = () =>
    view.canEdit
      ? `<form class="work-form" data-form="work-save">
           <div class="work-readonly">
             <span class="muted">Planned</span>
             <strong>${esc(d.planned_report) || '—'}${d.planned_occurrence ? ` ×${esc(d.planned_occurrence)}` : ''}</strong>
             <span class="muted">edit it from the Edit tab</span>
           </div>
           ${workField('Actual report', 'actual_report', d.actual_report)}
           ${workField('Actual occurrence', 'actual_occurrence', d.actual_occurrence)}
           ${workField('Additional report', 'additional_report', d.additional_report)}
           ${workField('Notes', 'notes', d.notes)}
           <div class="master-line">
             <label class="check"><input type="checkbox" name="skipped" ${d.skippedFlag ? 'checked' : ''}> Skipped</label>
             <label class="check"><input type="checkbox" name="leave" ${d.leave ? 'checked' : ''}> Leave</label>
           </div>
           <button type="submit">Save</button>
         </form>`
      : '<p class="muted">Read-only in this mode.</p>';

  const panels = {
    today: `
      <section class="card">
        <h2>${esc(d.day_name || 'Work day')}${d.skippedFlag ? ' <span class="muted">· skipped</span>' : d.leave ? ' <span class="muted">· leave</span>' : ''}</h2>
        ${editor()}
      </section>`,
    week: `
      <section class="card">
        <h2>This week</h2>
        ${table(view.week.days)}
      </section>`,
    month: `
      <section class="card">
        <h2>${esc(view.month)}</h2>
        <div class="report-tools">
          <button type="button" class="drawer-btn" data-action="work-report-download" data-format="csv">Download Excel</button>
          <button type="button" class="drawer-btn" data-action="work-report-download" data-format="pdf">Download PDF</button>
        </div>
        ${ui.planNotice ? `<p class="notice">${esc(ui.planNotice)}</p>` : ''}
        ${table(view.monthToDate.days)}
      </section>`,
    edit: `
      <section class="card">
        <h2>Edit · ${esc(view.month)}</h2>
        <p class="muted">Tap a field to change it; it saves when you leave the field.</p>
        ${reportOptions}
        ${table(view.monthToDate.days, { editable: true })}
      </section>`,
    plan: `
      <section class="card">
        <h2>Plan · ${esc(view.plan.month)}</h2>
        <p class="muted">The whole upcoming month. Planned and actual reports can be picked from your earlier ones.</p>
        ${reportOptions}
        <div class="plan-tools">
          <label class="field">Template month
            <input id="plan-month" type="month" value="${esc(view.plan.month)}">
          </label>
          <button type="button" class="drawer-btn" data-action="plan-template">Download template</button>
          <label class="import-label">Upload filled
            <input type="file" accept=".csv,text/csv" data-action="plan-upload">
          </label>
        </div>
        ${ui.planNotice ? `<p class="notice">${esc(ui.planNotice)}</p>` : ''}
        ${table(view.plan.days, { editable: true, plan: true })}
      </section>`
  };

  return `
    <div class="segmented">${segments}</div>
    ${panels[active] || panels.today}`;
}

/* ── master data ─────────────────────────────────────────────── */

const WEEKDAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

function foodForm(food = {}) {
  return `
    <form class="master-row food-row" data-form="food-save">
      <input type="hidden" name="original" value="${esc(food.name || '')}">
      <div class="master-line">
        <label class="mini-field grow">Name
          <input name="name" value="${esc(food.name || '')}" placeholder="Food name" required maxlength="80"></label>
        <label class="mini-field">Calories
          <input name="calories" type="number" min="0" step="1" value="${Number(food.calories) || 0}"></label>
      </div>
      <div class="master-line">
        <label class="mini-field">Protein (g)
          <input name="protein" type="number" min="0" step="0.1" value="${Number(food.protein) || 0}"></label>
        <label class="mini-field">Default qty
          <input name="default_qty" type="number" min="0" step="0.5" value="${Number(food.default_qty) || 1}"></label>
        <label class="mini-field">Meal types
          <input name="meal_types" value="${esc(food.meal_types || '')}" placeholder="Breakfast, Lunch"></label>
      </div>
      <div class="master-line">
        <label class="mini-field">Category
          <input name="category" value="${esc(food.category || '')}" placeholder="Main"></label>
        <label class="mini-field">Sub category
          <input name="sub_category" value="${esc(food.sub_category || '')}" placeholder="Side1"></label>
        <label class="check">
          <input type="checkbox" name="is_default" ${Number(food.is_default) ? 'checked' : ''}> Default
        </label>
      </div>
      <div class="master-line master-actions">
        <button type="submit">Save</button>
        ${food.name
          ? `<button type="button" class="danger-btn" data-action="food-catalogue-delete" data-name="${esc(food.name)}">Delete</button>`
          : ''}
      </div>
    </form>`;
}

export function renderMaster(view, ui = {}) {
  const folder = ui.masterFolder || '';
  const taskRow = (task = {}) => `
    <details class="master-task">
      <summary>
        <span class="master-task-name">${esc(task.area || 'New task')}</span>
        <span class="muted">${esc(task.planned_time || '')}</span>
      </summary>
      <form class="master-row task-row" data-form="task-save">
        <input type="hidden" name="id" value="${esc(task.id || '')}">
        <label class="mini-field grow">Task name
          <input name="area" value="${esc(task.area || '')}" placeholder="Task name" required maxlength="80"></label>
        <div class="master-line">
          <label class="mini-field">From
            <input name="time_start" type="time" value="${esc(task.range?.start || '')}"></label>
          <label class="mini-field">To
            <input name="time_end" type="time" value="${esc(task.range?.end || '')}"></label>
        </div>
        <div class="master-line day-picker">
          ${WEEKDAYS.map(
            (day) => `<label class="day-chip">
              <input type="checkbox" name="days" value="${day}"
                     ${(task.dayTokens || []).includes(day) ? 'checked' : ''}>
              <span>${day[0]}${day.slice(1).toLowerCase()}</span>
            </label>`
          ).join('')}
        </div>
        <div class="master-line">
          <label class="mini-field">Week
            <select name="week_part">
              <option value="">Every week</option>
              <option value="WeekA" ${task.weekPart === 'WeekA' ? 'selected' : ''}>Week A</option>
              <option value="WeekB" ${task.weekPart === 'WeekB' ? 'selected' : ''}>Week B</option>
            </select>
          </label>
          <label class="mini-field">Alternate with
            <select name="alternate_copy" data-action="copy-alternate">
              <option value="">—</option>
              ${view.alternateOptions
                .filter((option) => option.id !== task.id)
                .map((option) => `<option value="${esc(option.id)}">${esc(option.area)}</option>`)
                .join('')}
            </select>
          </label>
        </div>
        <div class="master-line master-actions">
          <button type="submit">Save</button>
          ${task.id
            ? `<button type="button" class="ghost-btn" data-action="task-copy" data-id="${esc(task.id)}">Copy</button>
               <button type="button" class="danger-btn" data-action="task-delete" data-id="${esc(task.id)}">Delete</button>`
            : ''}
        </div>
      </form>
    </details>`;

  const slides = view.sections
    .filter((section) => section.tasks.length)
    .map(
      (section) => `
      <section class="card master-slide routine-section section-${section.key}">
        <h2 class="section-title">${section.label} <span class="muted">${section.tasks.length}</span>
          <span class="note-arrows">
            <button type="button" data-action="master-prev" aria-label="Previous section">${ICONS.chevronLeft}</button>
            <button type="button" data-action="master-next" aria-label="Next section">${ICONS.chevronRight}</button>
          </span>
        </h2>
        ${section.tasks.map(taskRow).join('')}
      </section>`
    )
    .join('');

  const folderList = `
    <section class="card master-folders">
      <h2>Master data</h2>
      <button class="folder-row" data-action="master-open" data-folder="todo">
        <span class="folder-icon">${ICONS.routine}</span>
        <span class="folder-name">To Do list</span>
        <span class="muted">${view.tasks.length}</span>
        <span class="folder-chevron">${ICONS.chevronRight}</span>
      </button>
      <button class="folder-row" data-action="master-open" data-folder="food">
        <span class="folder-icon">${ICONS.food}</span>
        <span class="folder-name">Food</span>
        <span class="muted">${view.foods.length}</span>
        <span class="folder-chevron">${ICONS.chevronRight}</span>
      </button>
      <button class="folder-row" data-action="master-open" data-folder="work">
        <span class="folder-icon">${ICONS.work}</span>
        <span class="folder-name">Work</span>
        <span class="muted">${view.work.reports.length}</span>
        <span class="folder-chevron">${ICONS.chevronRight}</span>
      </button>
    </section>`;

  if (!folder) return folderList;

  const back = `<button class="folder-back" data-action="master-back">← Master</button>`;

  if (folder === 'work') {
    const work = view.work;

    return `${back}
      <section class="card">
        <h2>Report names <span class="muted">${work.reports.length}</span></h2>
        <p class="muted">These are the reports you can pick in the Edit and Plan tables. Deleting hides one; its work days stay untouched.</p>

        <form class="master-row report-add" data-form="work-report-add">
          <input name="name" placeholder="New report name" maxlength="60" required>
          <button type="submit">Add</button>
        </form>

        ${work.reports.length
          ? work.reports
              .map(
                (name) => `
          <div class="report-row">
            <span class="report-name">${esc(name)}</span>
            <button type="button" class="ghost-btn" data-action="work-report-edit" data-name="${esc(name)}">Edit</button>
            <button type="button" class="danger-btn" data-action="work-report-delete" data-name="${esc(name)}">Delete</button>
          </div>`
              )
              .join('')
          : '<p class="muted">No report names yet.</p>'}

        ${work.hiddenReports.length
          ? `<div class="hidden-sections">
               <span class="muted">Hidden reports</span>
               ${work.hiddenReports
                 .map(
                   (name) => `
                 <button type="button" class="hidden-chip" data-action="work-report-restore" data-name="${esc(name)}">
                   ＋ ${esc(name)}
                 </button>`
                 )
                 .join('')}
             </div>`
          : ''}
      </section>`;
  }

  if (folder === 'food') {
    const foodCard = (food) => `
      <details class="master-task">
        <summary>
          <span class="master-task-name">${esc(food.name)}</span>
          <span class="muted">${food.calories} cal${food.protein ? ` · ${food.protein} g` : ''}</span>
        </summary>
        ${foodForm(food)}
      </details>`;

    const addFood = view.canEditFoods
      ? `<details class="master-group add-food"><summary>＋ Add food</summary>${foodForm()}</details>`
      : '';

    const foodArrows = `
      <span class="note-arrows">
        <button type="button" data-action="master-prev" aria-label="Previous session">${ICONS.chevronLeft}</button>
        <button type="button" data-action="master-next" aria-label="Next session">${ICONS.chevronRight}</button>
      </span>`;

    const sessionCard = (session) => `
      <section class="card food-session-card food-session-${esc(session.key)}">
        <h2 class="food-session-title">${session.label}
          <span class="muted">${session.foods.length}</span>${foodArrows}</h2>
        ${addFood}
        ${session.foods.length
          ? session.foods.map(foodCard).join('')
          : '<p class="muted">Nothing here yet.</p>'}
      </section>`;

    const unassigned = view.unassignedFoods.length
      ? `<section class="card food-session-card">
           <h2 class="food-session-title">NOT ASSIGNED
             <span class="muted">${view.unassignedFoods.length}</span>${foodArrows}</h2>
           ${addFood}
           ${view.unassignedFoods.map(foodCard).join('')}
         </section>`
      : '';

    return `${back}
      <div class="master-carousel">
        <div class="master-track food-track">
          ${view.foodSections.map(sessionCard).join('')}
          ${unassigned}
        </div>
      </div>`;
  }

  return `${back}
    ${slides
      ? `<div class="master-carousel"><div class="master-track">${slides}</div></div>`
      : '<p class="empty">No tasks.</p>'}
    ${view.canEditTasks ? `<section class="card"><h2>New task</h2>${taskRow()}</section>` : ''}`;
}

/* ── app shell ───────────────────────────────────────────────── */

function updateDialog(update, appVersion) {
  if (!update) return '';

  return `
    <div class="modal-backdrop" data-action="update-later"></div>
    <section class="modal" role="dialog" aria-modal="true" aria-labelledby="update-title">
      <h2 class="modal-title" id="update-title">Update available</h2>
      <p class="modal-text">Daily Tracker ${esc(update.versionName || '')} is ready to install.</p>
      <p class="modal-text muted">You are on version ${esc(appVersion || 'dev')}. Install the newer version to get the latest fixes.</p>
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

        <button class="google-btn" data-action="google-signin"
                ${ui.googleAvailable ? '' : 'disabled'}>
          ${ICONS.google}<span>Continue with Google</span>
        </button>
        ${ui.googleAvailable
          ? ''
          : '<p class="muted onboarding-note">Google sign-in activates once the OAuth client is configured.</p>'}
        <div class="or-divider"><span>or set up manually</span></div>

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

export function renderApp(routeView, route, ui = {}) {
  return `
    <div class="app">
      ${renderTabs(routeView.tabs, { ...ui, date: route.date })}
      <main class="content" data-tab="${esc(route.tab)}">
        ${ui.page ? renderPage(ui.page, ui) : renderView(routeView, route, ui)}
      </main>
    </div>
    ${ui.restorePrompt ? restoreDialog() : ''}
    ${ui.updateProgress
      ? updateProgressDialog(ui.updateProgress)
      : updateDialog(ui.updateAvailable, ui.appVersion)}`;
}
