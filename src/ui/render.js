/**
 * HTML renderers.
 * ═══════════════════════════════════════════════════════════════════
 * Plain template functions: view model in, HTML string out. The app
 * replaces innerHTML on route changes and uses event delegation for
 * clicks. Every interpolated value goes through escapeHtml().
 */

import { escapeHtml as esc, pct, calories, dateLabel } from './format.js';

function bar(value) {
  const width = Math.max(0, Math.min(100, Number(value) || 0));
  return `<div class="pbar"><div class="pfill" style="width:${width}%"></div></div>`;
}

function taskRow(task, date) {
  const status = task.status || '';
  return `
    <div class="task ${status ? `task-${status.toLowerCase()}` : ''}">
      <button class="task-status" data-action="cycle-status"
              data-task="${esc(task.id)}" data-date="${esc(date)}"
              data-status="${esc(status)}"
              title="${esc(task.statusLabel)}">${esc(task.glyph)}</button>
      <div class="task-main">
        <div class="task-area">${esc(task.area)}</div>
        ${task.category ? `<div class="task-category">${esc(task.category)}</div>` : ''}
        ${task.planned || task.actual
          ? `<div class="task-time">${esc(task.planned)}${task.actual ? ` · actual ${esc(task.actual)}` : ''}</div>`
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
        <h1>DAILY TRACKER</h1>
        <input type="date" class="date-picker" value="${esc(view.date)}"
               data-action="change-date" aria-label="Date">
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

export function renderTabs(tabs, { menuOpen = false, notifStatus = null, updateStatus = null } = {}) {
  const active = tabs.find((tab) => tab.active);

  return `
    <header class="appbar">
      <button class="menu-btn" data-action="toggle-menu"
              aria-label="${menuOpen ? 'Close menu' : 'Open menu'}"
              aria-expanded="${menuOpen ? 'true' : 'false'}"
              aria-controls="drawer">☰</button>
      <span class="appbar-title">${active ? `${active.icon} ${esc(active.label)}` : 'Daily Tracker'}</span>
    </header>
    <div class="drawer-backdrop ${menuOpen ? 'show' : ''}" data-action="close-menu"></div>
    <aside id="drawer" class="drawer ${menuOpen ? 'open' : ''}"
           aria-label="Screens" aria-hidden="${menuOpen ? 'false' : 'true'}"
           ${menuOpen ? '' : 'inert'}>
      <div class="drawer-head">
        <span class="drawer-logo">🌿</span>
        <div>
          <div class="drawer-title">Daily Tracker</div>
          <div class="muted">routine · health · work</div>
        </div>
      </div>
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
      ${notifStatus
        ? `<div class="notif-status ${notifStatus.ok ? 'yes' : 'no'}">
             <span class="notif-flag">${notifStatus.ok ? '🔔 YES' : '🔕 NO'}</span>
             <span class="notif-message">${esc(notifStatus.message)}</span>
           </div>`
        : ''}
      ${updateStatus
        ? `<div class="notif-status ${updateStatus.ok ? 'yes' : 'no'}">
             <span class="notif-flag">${updateStatus.ok ? '⬆️ UPDATE YES' : '⬆️ UPDATE NO'}</span>
             <span class="notif-message">${esc(updateStatus.message)}</span>
           </div>`
        : ''}
    </aside>`;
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
    <section class="card streak">
      <span class="streak-current">🔥 ${view.streak.current}</span>
      <span class="muted">current · longest ${view.streak.longest} · total ${view.streak.total}</span>
    </section>
    ${sections || '<p class="empty">No tasks for this day.</p>'}`;
}

/* ── health ───────────────────────────────────────────────────── */

export function renderHealth(view) {
  const habits = view.habits
    .map(
      (habit) => `
      <div class="habit">
        <span class="habit-icon">${habit.icon}</span>
        <div class="habit-body">
          <div class="habit-top">
            <span>${esc(habit.label)}</span>
            <span class="muted">${habit.value} / ${habit.target}</span>
          </div>
          ${bar(habit.pct)}
          ${habit.hint ? `<span class="habit-hint muted">${esc(habit.hint)}</span>` : ''}
          <div class="pips" role="group" aria-label="${esc(habit.label)}">
            ${habit.pips
              .map(
                (on, index) => `
              <button class="pip ${on ? 'on' : 'off'}" data-action="health-set"
                      data-key="${esc(habit.key)}" data-value="${index + 1}"
                      aria-label="${esc(habit.label)} ${index + 1} ${on ? 'done' : 'not done'}"></button>`
              )
              .join('')}
          </div>
        </div>
        <div class="habit-controls">
          <button data-action="health-inc" data-key="${esc(habit.key)}" data-delta="-1"
                  aria-label="Decrease ${esc(habit.label)}">−</button>
          <button data-action="health-inc" data-key="${esc(habit.key)}" data-delta="1"
                  aria-label="Increase ${esc(habit.label)}">+</button>
        </div>
      </div>`
    )
    .join('');

  const activity = view.activity
    .map(
      (item) => `
      <div class="stat">
        <span class="stat-icon">${item.icon}</span>
        <span class="stat-value">${item.value}</span>
        <span class="muted">${esc(item.label)}</span>
      </div>`
    )
    .join('');

  return `
    <h2 class="view-title">Health · ${esc(view.date)}</h2>
    <section class="card">${habits}</section>
    <section class="card stats">${activity}</section>`;
}

/* ── food ────────────────────────────────────────────────────── */

export function renderFood(view) {
  const meals = view.meals
    .map(
      (meal) => `
      <section class="card meal">
        <h2>${esc(meal.meal)} <span class="muted">${meal.totals.calories} cal · ${meal.totals.protein} g</span></h2>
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
      </section>`
    )
    .join('');

  const n = view.nutrition;
  const status = view.empty
    ? '<p class="muted">No food or nutrition record for this day.</p>'
    : `<p class="status-line">${esc(n.status)}</p>`;

  return `
    <h2 class="view-title">Food · ${esc(view.date)}</h2>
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
    ${meals}`;
}

/* ── notes ───────────────────────────────────────────────────── */

export function renderNotes(view) {
  const categories = view.categories
    .map(
      (category) => `
      <section class="card note-category note-cat-${esc(category.key)}">
        <h2>${esc(category.label)} <span class="muted">${category.progress.done}/${category.progress.total}</span></h2>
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
                    title="Cycle status">${item.status === 'done' ? '✓' : item.status === 'pending' ? '✕' : item.status === 'ignored' ? '⊘' : '·'}</button>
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

  return `
    <h2 class="view-title">Notes · ${esc(view.date)}</h2>
    <div class="notes-carousel">
      <button class="carousel-arrow" data-action="notes-prev" aria-label="Previous notes section">‹</button>
      <div class="notes-track">${categories}</div>
      <button class="carousel-arrow" data-action="notes-next" aria-label="Next notes section">›</button>
    </div>`;
}

/* ── reminders ───────────────────────────────────────────────── */

export function renderReminders(view) {
  const fields = (item = {}, id = '') => `
    <form data-form="calendar-save" ${id ? `data-id="${esc(id)}"` : ''}>
      <select name="type">
        ${['reminder', 'birthday', 'anniversary']
          .map((type) => `<option value="${type}" ${item.type === type ? 'selected' : ''}>${type}</option>`)
          .join('')}
      </select>
      <input name="title" value="${esc(item.title || '')}" placeholder="Title" required maxlength="120">
      <input name="date" type="date" value="${esc(item.date || '')}">
      <input name="time" type="time" value="${esc(item.time || '')}">
      <input name="notes" value="${esc(item.notes || '')}" placeholder="Notes" maxlength="300">
      <input name="remind_min" type="number" min="0" step="1" value="${item.remind_min ?? 15}" aria-label="Minutes before">
      <button type="submit">Save</button>
    </form>`;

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
    <h2 class="view-title">Reminders · ${esc(view.date)}</h2>
    <section class="card">
      <h2>Add reminder</h2>
      <div class="inline-edit">${fields()}</div>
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
          <form data-form="countdown-save" data-id="${esc(item.id)}">
            <input name="title" value="${esc(item.title)}" placeholder="Title" required maxlength="120">
            <input name="deadline" type="date" value="${esc(item.deadline || '')}">
            <input name="notes" value="${esc(item.notes)}" placeholder="Notes" maxlength="300">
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
    <h2 class="view-title">Countdown · ${esc(view.date)}</h2>
    <section class="card">
      <h2>Add countdown</h2>
      <form class="inline-edit" data-form="countdown-save">
        <input name="title" placeholder="Title" required maxlength="120">
        <input name="deadline" type="date">
        <input name="notes" placeholder="Notes" maxlength="300">
        <button type="submit">Add</button>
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
    <h2 class="view-title">Aims</h2>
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

export function renderDashboard(view) {
  const h = view.history;
  const stat = (value, label) =>
    `<div class="stat"><span class="stat-value">${esc(String(value))}</span><span class="muted">${esc(label)}</span></div>`;

  const chart = h.recent.length
    ? `<div class="chart" role="img" aria-label="Completion of the last tracked days">
         ${h.recent
           .map(
             (day) => `
           <div class="chart-col" title="${esc(day.date)} · ${day.pct}%">
             <div class="chart-bar" style="height:${Math.max(3, day.pct)}%"></div>
             <span class="chart-label">${esc(String(day.date).slice(8))}</span>
           </div>`
           )
           .join('')}
       </div>`
    : '<p class="muted">No tracked days yet.</p>';

  return `
    <h2 class="view-title">Dashboard</h2>
    <section class="card">
      <h2>Today · ${esc(view.today.label)}</h2>
      <div class="hdr-row">
        <input type="date" class="date-picker" value="${esc(view.date)}"
               data-action="change-date" aria-label="Date">
        <span class="pct">${esc(view.today.text)}</span>
        ${bar(view.today.pct)}
      </div>
    </section>
    <section class="card">
      <h2>All time</h2>
      <div class="dash-grid">
        ${stat(h.days, 'days tracked')}
        ${stat(`${view.overallPct}%`, 'completion')}
        ${stat(h.yes, 'tasks done')}
        ${stat(h.no, 'missed')}
        ${stat(h.partial, 'partial')}
        ${stat(h.entries, 'entries')}
        ${stat(view.streak.current, 'streak now')}
        ${stat(view.streak.longest, 'best streak')}
      </div>
      <p class="muted">${h.firstDate ? `${esc(h.firstDate)} → ${esc(h.lastDate)}` : 'No history yet.'}</p>
    </section>
    <section class="card">
      <h2>Last tracked days</h2>
      ${chart}
    </section>
    <section class="card">
      <h2>Everything else</h2>
      <div class="dash-grid">
        ${stat(h.healthDays, 'health days')}
        ${stat(`${view.workPct}%`, 'work reported')}
        ${stat(`${h.workReported}/${h.workDays}`, 'work days')}
        ${stat(`${view.notesPct}%`, 'notes done')}
        ${stat(`${h.notesDone}/${h.notesTotal}`, 'notes')}
        ${stat(h.countdownsActive, 'countdowns')}
        ${stat(h.aims, 'aims')}
        ${stat(view.bestDay ? `${view.bestDay.pct}%` : '—', 'best recent day')}
      </div>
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

export function renderWork(view) {
  const d = view.day;

  const rows = view.monthDays.length
    ? view.monthDays
        .map(
          (row) => `
      <button class="work-row ${row.date === view.date ? 'active' : ''} ${row.done ? 'done' : ''}"
              data-action="goto-date" data-date="${esc(row.date)}">
        <span class="work-row-date">${esc(String(row.date).slice(8))}
          <span class="muted">${esc(row.day_name || '')}</span></span>
        <span class="work-row-plan">${esc(row.planned) || '—'}</span>
        <span class="work-row-actual">${esc(row.actual) || 'pending'}</span>
      </button>`
        )
        .join('')
    : '<p class="muted">No work days this month.</p>';

  return `
    <h2 class="view-title">Work · ${esc(view.date)}</h2>
    <section class="card">
      <div class="hdr-row">
        <input type="date" class="date-picker" value="${esc(view.date)}"
               data-action="change-date" aria-label="Date">
        <span class="muted">${esc(view.month)} · ${view.monthProgress.done}/${view.monthProgress.total} reported</span>
      </div>
    </section>
    <section class="card">
      <h2>${esc(d.day_name || 'Work day')}${d.skipped ? ' <span class="muted">· skipped</span>' : ''}</h2>
      ${view.canEdit
        ? `<form class="work-form" data-form="work-save">
             ${workField('Planned report', 'planned_report', d.planned_report)}
             ${workField('Planned occurrence', 'planned_occurrence', d.planned_occurrence)}
             ${workField('Actual report', 'actual_report', d.actual_report)}
             ${workField('Actual occurrence', 'actual_occurrence', d.actual_occurrence)}
             ${workField('Additional report', 'additional_report', d.additional_report)}
             ${workField('Notes', 'notes', d.notes)}
             <label class="check"><input type="checkbox" name="skipped" ${d.skipped ? 'checked' : ''}> Skipped</label>
             <button type="submit">Save</button>
           </form>`
        : '<p class="muted">Read-only in this mode.</p>'}
    </section>
    <section class="card">
      <h2>Month</h2>
      <div class="work-table">${rows}</div>
    </section>`;
}

/* ── master data ─────────────────────────────────────────────── */

const WEEKDAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

export function renderMaster(view) {
  const taskRow = (task = {}) => `
    <form class="master-row task-row" data-form="task-save">
      <input type="hidden" name="id" value="${esc(task.id || '')}">
      <div class="master-line">
        <input class="grow" name="area" value="${esc(task.area || '')}" placeholder="Task name"
               aria-label="Task name" required maxlength="80">
        <span class="task-category">${esc(task.category || 'NEW')}</span>
      </div>
      <div class="master-line">
        <label class="mini-field">From
          <input name="time_start" type="time" value="${esc(task.range?.start || '')}"></label>
        <label class="mini-field">To
          <input name="time_end" type="time" value="${esc(task.range?.end || '')}"></label>
        <label class="mini-field">Burn
          <input name="burn_calories" type="number" min="0" step="1"
                 value="${Number(task.burn_calories) || 0}"></label>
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
      <button type="submit">Save</button>
    </form>`;

  const sections = view.sections
    .filter((section) => section.tasks.length)
    .map(
      (section) => `
      <section class="card routine-section section-${section.key} master-section">
        <h2 class="section-title">${section.label} <span class="muted">${section.tasks.length}</span></h2>
        ${section.tasks.map(taskRow).join('')}
      </section>`
    )
    .join('');

  const eventForm = (item = {}) => `
    <form class="master-row event-row" data-form="calendar-save"
          ${item.id ? `data-id="${esc(item.id)}"` : ''}>
      <div class="master-line">
        <input class="grow" name="title" value="${esc(item.title || '')}" placeholder="Event name"
               required maxlength="120">
        <select name="type">
          ${['reminder', 'birthday', 'anniversary']
            .map((type) => `<option value="${type}" ${item.type === type ? 'selected' : ''}>${type}</option>`)
            .join('')}
        </select>
      </div>
      <div class="master-line">
        <label class="mini-field">Date
          <input name="date" type="date" value="${esc(item.date || '')}"></label>
        <label class="mini-field">Time
          <input name="time" type="time" value="${esc(item.timeValue || '')}"></label>
        <label class="mini-field">Before
          <input name="remind_min" type="number" min="0" step="1" value="${item.remind_min ?? 15}"></label>
      </div>
      <div class="master-line">
        <input class="grow" name="notes" value="${esc(item.notes || '')}" placeholder="Notes" maxlength="300">
        <button type="submit">Save</button>
      </div>
    </form>`;

  const events = view.events
    .map(
      (item) => `
      <details class="master-event">
        <summary>${item.icon} ${esc(item.title || '(untitled)')}
          <span class="muted">${esc(item.date || '')} ${esc(item.time || '')}</span></summary>
        ${eventForm(item)}
        <div class="row-actions">
          <button data-action="calendar-delete" data-id="${esc(item.id)}">🗑 Delete</button>
        </div>
      </details>`
    )
    .join('');

  return `
    <h2 class="view-title">Master data</h2>
    ${sections || '<p class="empty">No tasks.</p>'}
    ${view.canEditTasks ? `<section class="card"><h2>New task</h2>${taskRow()}</section>` : ''}
    <section class="card">
      <h2>Events <span class="muted">${view.events.length}</span></h2>
      ${events || '<p class="muted">No events.</p>'}
      ${view.canEditEvents
        ? `<details class="master-group"><summary>➕ New event</summary>${eventForm()}</details>`
        : ''}
    </section>`;
}

/* ── app shell ───────────────────────────────────────────────── */

export function renderView(routeView, route) {
  if (route.tab === 'health') return renderHealth(routeView.health);
  if (route.tab === 'food') return renderFood(routeView.food);
  if (route.tab === 'notes') return renderNotes(routeView.notes);
  if (route.tab === 'rem') return renderReminders(routeView.reminders);
  if (route.tab === 'countdown') return renderCountdown(routeView.countdown);
  if (route.tab === 'transform') return renderAims(routeView.aims);
  if (route.tab === 'dashboard') return renderDashboard(routeView.dashboard);
  if (route.tab === 'work') return renderWork(routeView.work);
  if (route.tab === 'master') return renderMaster(routeView.master);
  if (route.tab === 'routine') return renderRoutine(routeView.routine);

  return `
    <h2 class="view-title">${esc(routeView.tabs.find((t) => t.active)?.label || route.tab)}</h2>
    <p class="empty">This tab moves to the new UI in a later Phase 2 slice.</p>`;
}

export function renderApp(routeView, route, ui = {}) {
  return `
    <div class="app">
      ${renderTabs(routeView.tabs, ui)}
      <main class="content" data-tab="${esc(route.tab)}">
        ${renderView(routeView, route)}
      </main>
    </div>`;
}
