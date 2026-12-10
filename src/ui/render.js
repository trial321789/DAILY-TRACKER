/**
 * HTML renderers.
 * ═══════════════════════════════════════════════════════════════════
 * Plain template functions: view model in, HTML string out. The app
 * replaces innerHTML on route changes and uses event delegation for
 * clicks. Every interpolated value goes through escapeHtml().
 */

import { escapeHtml as esc, pct, calories } from './format.js';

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

/* ── tabs ──────────────────────────────────────────────────────── */

export function renderTabs(tabs) {
  return `
    <nav class="tabbar" role="tablist">
      ${tabs
        .map(
          (tab) => `
        <button class="tab ${tab.active ? 'active' : ''}" role="tab"
                aria-selected="${tab.active ? 'true' : 'false'}"
                data-action="switch-tab" data-tab="${esc(tab.key)}"
                title="${esc(tab.label)}">${tab.icon}<span>${esc(tab.label)}</span></button>`
        )
        .join('')}
    </nav>`;
}

/* ── routine ──────────────────────────────────────────────────── */

export function renderRoutine(view) {
  const groups = view.groups
    .map(
      (group) => `
      <section class="card group">
        <h2>${esc(group.head)}</h2>
        ${group.tasks.map((task) => taskRow(task, view.header.date)).join('')}
      </section>`
    )
    .join('');

  return `
    ${header(view.header)}
    <section class="card streak">
      <span class="streak-current">🔥 ${view.streak.current}</span>
      <span class="muted">current · longest ${view.streak.longest} · total ${view.streak.total}</span>
    </section>
    ${groups || '<p class="empty">No tasks for this day.</p>'}`;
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

/* ── notes ───────────────────────────────────────────────────── */

export function renderNotes(view) {
  const categories = view.categories
    .map(
      (category) => `
      <section class="card note-category">
        <h2>${esc(category.label)} <span class="muted">${category.progress.done}/${category.progress.total}</span></h2>
        ${category.items.length
          ? category.items
              .map(
                (item) => `
          <div class="note ${item.status ? `note-${item.status}` : ''}">
            <span class="note-status">${item.status === 'done' ? '✓' : item.status === 'pending' ? '✕' : item.status === 'ignored' ? '⊘' : '·'}</span>
            <span>${esc(item.text)}</span>
          </div>`
              )
              .join('')
          : '<p class="muted">Nothing yet.</p>'}
      </section>`
    )
    .join('');

  return `<h2 class="view-title">Notes · ${esc(view.date)}</h2>${categories}`;
}

/* ── dashboard ───────────────────────────────────────────────── */

export function renderDashboard(view) {
  const heads = Object.entries(view.byHead)
    .map(
      ([head, value]) => `
      <div class="head-row">
        <span class="head-name">${esc(head || 'Other')}</span>
        <span class="muted">${value.yes}/${value.total}</span>
        ${bar(pct(value.yes, value.total))}
      </div>`
    )
    .join('');

  const nutrition = view.nutrition
    ? `
      <div class="dash-grid">
        <div class="stat"><span class="stat-value">${calories(view.nutrition.calories)}</span><span class="muted">food</span></div>
        <div class="stat"><span class="stat-value">${calories(view.nutrition.target)}</span><span class="muted">target</span></div>
        <div class="stat"><span class="stat-value">${calories(view.nutrition.workoutBurn)}</span><span class="muted">workout</span></div>
        <div class="stat"><span class="stat-value">${calories(view.nutrition.watchBurn)}</span><span class="muted">watch</span></div>
        <div class="stat"><span class="stat-value">${calories(view.nutrition.deficit)}</span><span class="muted">deficit</span></div>
      </div>
      <p class="status-line">${esc(view.nutrition.status)}</p>`
    : '<p class="muted">No nutrition record for this day.</p>';

  return `
    ${header(view.header)}
    <section class="card">
      <h2>Streak</h2>
      <div class="dash-grid">
        <div class="stat"><span class="stat-value">${view.streak.current}</span><span class="muted">current</span></div>
        <div class="stat"><span class="stat-value">${view.streak.longest}</span><span class="muted">longest</span></div>
        <div class="stat"><span class="stat-value">${view.streak.total}</span><span class="muted">30-day total</span></div>
      </div>
      <p class="muted">Window ${esc(view.streak.windowStart)} → ${esc(view.streak.windowEnd)}</p>
    </section>
    <section class="card">
      <h2>Completion by group</h2>
      ${heads || '<p class="muted">No data.</p>'}
    </section>
    <section class="card">
      <h2>Nutrition</h2>
      ${nutrition}
    </section>
    <section class="card">
      <h2>Health</h2>
      <div class="dash-grid">
        <div class="stat"><span class="stat-value">${view.health.water}</span><span class="muted">water</span></div>
        <div class="stat"><span class="stat-value">${view.health.break}</span><span class="muted">break</span></div>
        <div class="stat"><span class="stat-value">${view.health.steps}</span><span class="muted">steps</span></div>
      </div>
    </section>
    <section class="card">
      <h2>Notes</h2>
      <p>${view.notes.done} / ${view.notes.total} done · ${view.notes.pct}%</p>
    </section>`;
}

/* ── app shell ───────────────────────────────────────────────── */

export function renderView(routeView, route) {
  if (route.tab === 'health') return renderHealth(routeView.health);
  if (route.tab === 'notes') return renderNotes(routeView.notes);
  if (route.tab === 'dashboard') return renderDashboard(routeView.dashboard);
  if (route.tab === 'routine') return renderRoutine(routeView.routine);

  return `
    <h2 class="view-title">${esc(routeView.tabs.find((t) => t.active)?.label || route.tab)}</h2>
    <p class="empty">This tab moves to the new UI in a later Phase 2 slice.
    The Routine, Health, Notes and Dashboard tabs are live.</p>`;
}

export function renderApp(routeView, route) {
  return `
    <div class="app">
      ${renderTabs(routeView.tabs)}
      <main class="content" data-tab="${esc(route.tab)}">
        ${renderView(routeView, route)}
      </main>
    </div>`;
}
