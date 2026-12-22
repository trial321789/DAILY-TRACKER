/** Drawer, full-screen pages (Profile / Notifications / Settings) and previews. */

import { escapeHtml as esc } from './format.js';
import { ICONS } from './icons.js';
import { ACCENTS } from '../profile.js';
import { todayISO } from '../core/datetime.js';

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

function notificationPreview(type = 'popup') {
  return `
    <div class="notif-preview panel">
      <div class="notif-preview-head">
        <span>Daily Tracker</span>
        <span>now</span>
      </div>
      <div class="notif-preview-row">
        <div class="notif-preview-text">
          <strong>Water</strong>
          <span class="muted">9:00 AM · Drink water.</span>
        </div>
      </div>
      <div class="notif-preview-actions">
        <span class="alarm-btn primary">Yes</span>
        <span class="alarm-btn">No</span>
      </div>
    </div>`;
}

function alarmPreview() {
  return `
    <div class="alarm-mock">
      <div class="alarm-clock">09:00</div>
      <div class="alarm-card animation-card">
        <strong class="alarm-title">Water</strong>
        <div class="anim-frame">${staticStickMan('water')}</div>
        <span class="muted">Drinking animation</span>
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
          <div class="drawer-title">${userName ? `${esc(userName.toUpperCase())}'S DAILY TRACKER` : 'DAILY TRACKER'} <span class="sale-badge">SALE</span></div>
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
        <button class="drawer-page-row" data-action="open-page" data-page="help">
          ${ICONS.help}<span>Help / Tutorial</span>
          <span class="muted drawer-summary-note">how it works</span>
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
 * One collapsible tutorial section. `items` are authored HTML strings
 * (only constant markup from this file, never user data).
 */
function tutorialStep(title, items, open = false) {
  return `
    <details class="tutorial-step" ${open ? 'open' : ''}>
      <summary>${esc(title)}</summary>
      <ul>${items.map((item) => `<li>${item}</li>`).join('')}</ul>
    </details>`;
}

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

  if (section === 'help') {
    return `
      ${pageHead('Help / Tutorial')}
      <div class="page-box">
        <p class="muted">Daily Tracker keeps your routine, health, food, notes, goals and office work in one place, fully on your phone. Open a section below to read how it works.</p>
        <button class="drawer-btn" data-action="tour-start">▶ Start guided tour</button>
        <p class="muted">The tour walks you through the app and tells you what each control does. You can stop at any time.</p>
        ${tutorialStep('Getting around', [
          'Every screen is for <b>one day</b>. Change the date at the top to move between days; future days are for planning.',
          'The <b>menu</b> holds all screens, plus Profile, Notifications, Help and Settings.',
          'Your data stays on the phone. Settings → Backup saves a copy to Downloads or shares it anywhere.'
        ], true)}
        ${tutorialStep('To Do', [
          'Tap the circle to cycle a task: <b>Yes → No → Partial → empty</b>.',
          'Each task shows its <b>plan</b> time and the <b>actual</b> time; the pencil edits the actual time.',
          'When one task runs late, the tasks after it <b>shift</b> so the rest of the day stays realistic.',
          '<b>Abandon</b> marks the whole day as not done with a reason; undo it from the banner.'
        ])}
        ${tutorialStep('Health', [
          'Water, break and your own custom habits each have their own card and hour window.',
          'Tap a slot to tick it, or drag across several slots to tick a whole range.',
          'Edit the window and the interval in the card; the reminder alarms follow them.'
        ])}
        ${tutorialStep('Workout', [
          'Log activity in minutes and keep an eye on the burn it adds to your day.',
          'The step counter reads the phone sensor - tap Auto to pull the steps you walked.'
        ])}
        ${tutorialStep('Food', [
          'Every meal has its own card: pick a food from the catalogue, set the quantity and add it.',
          'The day total and the nutrition card update as you add or delete entries.',
          'The food catalogue itself is edited in <b>Master → Food</b>.'
        ])}
        ${tutorialStep('Notes', [
          'Five categories: positive, improve, common, learned and office.',
          'Tap a note to cycle its status, or edit and delete it from the card controls.',
          'The bottom section reviews the last seven days so you can see patterns.'
        ])}
        ${tutorialStep('Reminders, Countdown and Aims', [
          'Reminders are calendar items: add one with date and time, then edit or delete it from the list.',
          'Countdown shows deadlines with the days left; done ones can be closed.',
          'Aims are goals; each can link to a countdown and collect step or note entries.'
        ])}
        ${tutorialStep('Work', [
          'Fill the daily report (planned and actual), then browse it by week or month.',
          'Edit corrects a day; Plan fills the month ahead, with a CSV template you can download, fill and upload back.',
          'The tables can be exported to CSV, Excel or PDF from the screen.'
        ])}
        ${tutorialStep('Master data', [
          'To Do list: every routine task - name, category, planned time, alternate days and more.',
          'Food: the food catalogue used by the Food screen.',
          'Work: the report names offered in the Work screens.'
        ])}
        ${tutorialStep('Notifications', [
          '<b>Alarm</b> rings full-screen for reminders; <b>On-screen</b> is the gentle water/break popup; <b>Pop-up</b> is a normal notification for tasks and events.',
          'The style setting (Popup or Animation) decides how water and break nudges appear.',
          'Allow notifications, alarms and full-screen alarms in Android settings - the page shows each one and opens the right setting.',
          'Use the test buttons to check that everything is allowed before relying on it.'
        ])}
        ${tutorialStep('Backup, Google and updates', [
          'A backup is written to Downloads when the app closes; restore it from Settings → Backup after a reinstall.',
          'Optionally connect Google to keep a copy in your own Drive - it is the same backup file, synced by hand.',
          'Settings → Check updates looks for a new version and offers to install it.'
        ])}
      </div>`;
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

        </div>
        <div class="page-box">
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

        </div>
        <div class="page-box">
          <h3 class="setting-head">Notification type</h3>
          <div class="style-chips">
            <button class="style-chip ${ui.notifType === 'animation' ? '' : 'active'}" data-action="notif-type" data-type="popup">Popup</button>
            <button class="style-chip ${ui.notifType === 'animation' ? 'active' : ''}" data-action="notif-type" data-type="animation">Animation</button>
          </div>
          ${pageRow({ page: 'notifications/style', icon: ICONS.clock, label: 'Preview', value: ui.notifType === 'animation' ? 'Animation' : 'Popup' })}
          <div class="test-actions">
            <button class="drawer-btn" data-action="test-notification">Test popup</button>
            <button class="drawer-btn" data-action="test-alarm">Test animation</button>
          </div>
          <p class="muted">Water and break reminders follow this style: the full-screen stick man or a popup notification. Android limits how many alarms an app can hold, so reminders ring at most once an hour even if the Health interval is shorter.</p>
        </div>
        </div>`;
    }

    if (screen === 'style') {
      return `
        ${pageHead('Notification style')}
        <div class="page-box">
          <p class="muted">Water and break reminders use this style: the full-screen stick man with a single tone, or a popup notification.</p>
          ${ui.notifType === 'animation' ? alarmPreview() : notificationPreview()}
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
        </div>
        <div class="page-box">
          <h3 class="setting-head">Sale copy</h3>
          <button class="drawer-btn" data-action="starter-reset">Reload starter data</button>
          <p class="muted">Puts back the sale app's starter To Do, workout and food list. Your name, theme and Google account are kept; everything else in the sale app is replaced.</p>
        </div>`;
    }

    if (screen === 'backup') {
      return `
        ${pageHead('Backup')}
        <div class="page-box">
          <label class="field">Password (optional)
            <input id="backup-password" type="password" placeholder="Encrypts the file" autocomplete="off">
          </label>
          <button class="drawer-btn" data-action="backup-save">Save backup now</button>
          <button class="drawer-btn" data-action="backup-share">Share backup (mail / Drive)</button>
          <button class="drawer-btn" data-action="backup-restore">Restore backup</button>
          <p class="muted">A backup is saved to Downloads whenever the app closes. Share it to your mail or Drive to keep a cloud copy; after a reinstall, restore it here.</p>
          <p class="muted">With a password, the saved/shared file is encrypted (AES-GCM). The automatic backup is not encrypted - keep it private.</p>
        </div>`;
    }
  }

  return '';
}
